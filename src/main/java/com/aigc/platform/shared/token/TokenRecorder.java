package com.aigc.platform.shared.token;

import com.aigc.platform.account.ClassStudent;
import com.aigc.platform.account.ClassStudentRepository;
import com.aigc.platform.account.TempToken;
import com.aigc.platform.account.TempTokenRepository;
import com.aigc.platform.account.UserAccount;
import com.aigc.platform.account.UserAccountRepository;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.model.ApiKeyResolver;
import com.aigc.platform.shared.model.ModelAdapter;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.model.ModelResponse;
import com.aigc.platform.shared.model.Modality;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.Comparator;
import java.util.List;

/**
 * Token 记录 AOP 切面
 * 包住 ModelAdapter.invoke()，自动记消耗 + 扣余额
 *
 * 关键设计：LLM 调用必须在事务外执行，否则 SQLite 写锁会阻塞 HTTP 请求
 * 事务边界：扣预估余额（小事务1）→ LLM 调用（无事务）→ 记录实际消耗并多退少补（小事务2）
 *
 * 扣减策略：优先消耗临时 Token 额度（登记 usedAmount，余额不变，未用部分到期回收），不足时再从永久余额中扣除
 */
@Slf4j
@Aspect
@Component
@RequiredArgsConstructor
public class TokenRecorder {

    private final TokenRecordRepository tokenRecordRepository;
    private final UserAccountRepository userAccountRepository;
    private final TempTokenRepository tempTokenRepository;
    private final ClassStudentRepository classStudentRepository;
    private final ApiKeyResolver apiKeyResolver;
    private final TransactionTemplate transactionTemplate;
    private final com.aigc.platform.shared.common.SqliteBusyRetry sqliteBusyRetry;
    /** 剧集积分回写（原生 SQL，避免 shared 包反向依赖 workshop 仓储） */
    private final JdbcTemplate jdbcTemplate;
    /** 统一计价口径：视频按档位×秒数，与前端展示同源 */
    private final TokenPricing tokenPricing;

    /**
     * 切面包住所有 ModelAdapter 实现的 invoke 方法
     *
     * 流程：小事务1(扣预估) → 无事务(LLM调用) → 小事务2(记录实际+多退少补)
     *
     * 用户自有 Key（账户中心 → 模型接入 配置）：调用走用户自己的供应商账号，
     * 不扣平台余额/临时 Token，仅记 TokenRecord（keySource=USER）便于统计
     */
    @Around("execution(* com.aigc.platform.shared.model.ModelAdapter.invoke(..))")
    public Object recordTokenConsumption(ProceedingJoinPoint joinPoint) throws Throwable {
        ModelRequest request = extractRequest(joinPoint);

        // 小事务1：检查余额 + 扣预估
        // 扣费账户：当前上下文用户（HTTP 请求线程由拦截器写入 / Job 线程由 TaskRunner 写入）
        Long contextUserId = UserContext.get();
        boolean ownKey = apiKeyResolver.usesUserKey(request);
        int estimatedCost = ownKey ? 0 : estimateCost(request);
        DeductResult deductResult;
        if (ownKey) {
            // 自有 Key：零扣费，仅确定记账账户
            UserAccount account = resolveAccount(contextUserId);
            deductResult = new DeductResult(account.getId(), 0, 0);
        } else {
            deductResult = sqliteBusyRetry.execute("token.deduct", () -> transactionTemplate.execute(status -> {
                UserAccount account = resolveAccount(contextUserId);

                // 可用余额 = 永久余额（临时 Token 申请时已计入余额，不可重复计算）
                long totalAvailable = account.getTokenBalance();
                if (totalAvailable < estimatedCost) {
                    throw new InsufficientTokenException(
                            "积分余额不足，当前剩余 " + totalAvailable + "，预估需要 " + estimatedCost);
                }

                // 优先消耗临时 Token
                long remainingToDeduct = estimatedCost;
                List<TempToken> activeTokens = tempTokenRepository
                        .findByUserIdAndStatus(account.getId(), TempToken.Status.ACTIVE)
                        .stream()
                        .sorted(Comparator.comparing(TempToken::getExpiresAt)) // 先到期的先用
                        .toList();

                for (TempToken tt : activeTokens) {
                    if (remainingToDeduct <= 0) break;
                    long available = tt.getAmount() - tt.getUsedAmount();
                    long deduct = Math.min(available, remainingToDeduct);
                    tt.setUsedAmount(tt.getUsedAmount() + deduct);
                    remainingToDeduct -= deduct;
                    tempTokenRepository.save(tt);
                }

                // 如果还有剩余，从永久余额扣除
                if (remainingToDeduct > 0) {
                    account.setTokenBalance(account.getTokenBalance() - remainingToDeduct);
                    userAccountRepository.save(account);
                }

                return new DeductResult(account.getId(), estimatedCost - remainingToDeduct, remainingToDeduct);
            }));
        }

        // 无事务：执行 LLM 调用（可能耗时数分钟）
        ModelResponse response;
        try {
            response = (ModelResponse) joinPoint.proceed();
        } catch (Exception e) {
            // 供应商未成功，退回预扣的 Token
            log.warn("Model invocation failed, refunding pre-deducted tokens: {}", e.getMessage());
            refundDeduction(deductResult);
            throw e;
        }

        // 小事务2：记录实际消耗 + 多退少补
        int actualCost = response.getTokenCount();
        boolean estimated = response.isEstimated();

        // 仅当视频适配器未返回模型精确报价（仍为占位值且 estimated=true）时才按统一价目表重算
        if (!ownKey && estimated && request.getModality() == Modality.VIDEO) {
            actualCost = estimateCost(request);
        }

        int refund = estimatedCost - actualCost; // 正数=退还，负数=补扣

        if (!ownKey && refund != 0) {
            // 退款逻辑：先退回到临时 Token（按原路退回），再退回到永久余额
            refundDeductionWithAdjustment(deductResult, refund);
        }

        // 记录 Token 消耗（归属到扣费账户及其班级），同步写入模型/通道/真实 Token/人民币成本用于对账
        final boolean useOwnKey = ownKey;
        final int recordedCost = actualCost;
        final String recordedModel = resolveModel(request, response);
        final String recordedProvider = response.getProvider();
        final Integer recordedProviderTokens = resolveProviderTokens(response);
        final Double recordedCostRmb = tokenPricing.tokensToRmb(recordedCost);
        final String recordedTaskId = response.getProviderTaskId();
        sqliteBusyRetry.executeVoid("token.record", () -> transactionTemplate.executeWithoutResult(status -> {
            Long payerId = deductResult.accountId();
            Long classId = classStudentRepository.findByStudentId(payerId).stream()
                    .findFirst()
                    .map(ClassStudent::getClassId)
                    .orElse(null);
            TokenRecord record = TokenRecord.builder()
                    .jobId(request.getJobId())
                    .userId(payerId)
                    .classId(classId)
                    .scene(request.getScene() != null ? request.getScene() : "UNKNOWN")
                    .tokenCount(recordedCost)
                    .estimated(estimated)
                    .resultFileRef(response.getContent())
                    .keySource(useOwnKey ? "USER" : "PLATFORM")
                    .model(recordedModel)
                    .provider(recordedProvider)
                    .providerTokens(recordedProviderTokens)
                    .costRmb(recordedCostRmb)
                    .providerTaskId(recordedTaskId)
                    .build();
            tokenRecordRepository.save(record);

            // 剧集积分回写：把本次实际扣费累加到任务所属分集（用于剧集表「本集消耗」）
            int episodeCost = useOwnKey ? 0 : recordedCost;
            if (request.getJobId() != null && episodeCost > 0) {
                jdbcTemplate.update("UPDATE episode SET points_used = COALESCE(points_used, 0) + ? "
                                + "WHERE id = COALESCE("
                                + "  (SELECT episode_id FROM generation_job WHERE id = ?), "
                                + "  (SELECT CASE UPPER(j.target_type) "
                                + "            WHEN 'EPISODE' THEN j.target_id "
                                + "            WHEN 'SHOT' THEN (SELECT s.episode_id FROM shot s WHERE s.id = j.target_id) "
                                + "            WHEN 'SCRIPT' THEN (SELECT sc.episode_id FROM script sc WHERE sc.id = j.target_id) "
                                + "          END "
                                + "   FROM generation_job j WHERE j.id = ?))",
                        episodeCost, request.getJobId(), request.getJobId());
            }
        }));

        log.info("Token consumed: {} (estimated={}, tempUsed={}, permUsed={}, refund={}, jobId={}, scene={}, keySource={})",
                actualCost, estimated, deductResult.tempUsed, deductResult.permUsed, refund,
                request.getJobId(), request.getScene(), useOwnKey ? "USER" : "PLATFORM");

        return response;
    }

    /**
     * 解析扣费账户：优先当前上下文用户（真实发起人），无上下文或账户不存在时回退首个账户（兼容旧链路）
     */
    private UserAccount resolveAccount(Long contextUserId) {
        if (contextUserId != null) {
            UserAccount account = userAccountRepository.findById(contextUserId).orElse(null);
            if (account != null) {
                return account;
            }
        }
        // 走到这里说明扣费时没有用户上下文：异步任务丢失了 userId，或者代码路径没设置 UserContext。
        // 静默回退到「第一个账户」会把费用记到别人头上（通常是管理员），是并发下最难发现的对账错误。
        log.warn("扣费上下文缺失：本次消耗将记账到第一个账户，请检查该链路是否丢失 userId");
        return userAccountRepository.findSingle()
                .orElseThrow(() -> new IllegalStateException("No user account found"));
    }

    /**
     * 退款到临时 Token 和永久余额
     */
    private void refundDeduction(DeductResult result) {
        sqliteBusyRetry.executeVoid("token.refund", () -> transactionTemplate.executeWithoutResult(status -> {
            // 退还临时 Token 部分
            if (result.tempUsed > 0) {
                List<TempToken> activeTokens = tempTokenRepository
                        .findByUserIdAndStatus(result.accountId, TempToken.Status.ACTIVE)
                        .stream()
                        .sorted(Comparator.comparing(TempToken::getExpiresAt).reversed()) // 后到期的先退
                        .toList();
                long remainingRefund = result.tempUsed;
                for (TempToken tt : activeTokens) {
                    if (remainingRefund <= 0) break;
                    long canRefund = Math.min(tt.getUsedAmount(), remainingRefund);
                    tt.setUsedAmount(tt.getUsedAmount() - canRefund);
                    remainingRefund -= canRefund;
                    tempTokenRepository.save(tt);
                }
            }
            // 退还永久余额部分
            if (result.permUsed > 0) {
                UserAccount account = userAccountRepository.findById(result.accountId).orElseThrow();
                account.setTokenBalance(account.getTokenBalance() + result.permUsed);
                userAccountRepository.save(account);
            }
        }));
    }

    /**
     * 多退少补：根据实际消耗调整预扣
     * 流程：先退全部预扣，再按实际消耗重新扣
     */
    private void refundDeductionWithAdjustment(DeductResult result, int refund) {
        sqliteBusyRetry.executeVoid("token.adjust", () -> transactionTemplate.executeWithoutResult(status -> {
            if (refund > 0) {
                // 退 Token
                long remainingRefund = refund;
                // 先退还到永久余额部分
                if (result.permUsed > 0) {
                    long permRefund = Math.min(result.permUsed, remainingRefund);
                    UserAccount account = userAccountRepository.findById(result.accountId).orElseThrow();
                    account.setTokenBalance(account.getTokenBalance() + permRefund);
                    userAccountRepository.save(account);
                    remainingRefund -= permRefund;
                }
                // 再退还到临时 Token
                if (remainingRefund > 0) {
                    List<TempToken> activeTokens = tempTokenRepository
                            .findByUserIdAndStatus(result.accountId, TempToken.Status.ACTIVE)
                            .stream()
                            .sorted(Comparator.comparing(TempToken::getExpiresAt).reversed())
                            .toList();
                    for (TempToken tt : activeTokens) {
                        if (remainingRefund <= 0) break;
                        long canRefund = Math.min(tt.getUsedAmount(), remainingRefund);
                        tt.setUsedAmount(tt.getUsedAmount() - canRefund);
                        remainingRefund -= canRefund;
                        tempTokenRepository.save(tt);
                    }
                }
            } else {
                // 补扣
                long remainingDeduct = -refund;
                // 优先从临时 Token 补扣
                List<TempToken> activeTokens = tempTokenRepository
                        .findByUserIdAndStatus(result.accountId, TempToken.Status.ACTIVE)
                        .stream()
                        .sorted(Comparator.comparing(TempToken::getExpiresAt))
                        .toList();
                for (TempToken tt : activeTokens) {
                    if (remainingDeduct <= 0) break;
                    long available = tt.getAmount() - tt.getUsedAmount();
                    long deduct = Math.min(available, remainingDeduct);
                    tt.setUsedAmount(tt.getUsedAmount() + deduct);
                    remainingDeduct -= deduct;
                    tempTokenRepository.save(tt);
                }
                if (remainingDeduct > 0) {
                    UserAccount account = userAccountRepository.findById(result.accountId).orElseThrow();
                    // 补扣封顶：余额只兜到 0，不再扣成负数。
                    // 改造前这里直接减，实测出现过 -493 分的账户（学生：「只出了 2 个视频积分就变负」）。
                    long balance = account.getTokenBalance();
                    long deduct = Math.min(Math.max(balance, 0L), remainingDeduct);
                    if (deduct < remainingDeduct) {
                        log.warn("补扣超过可用余额，余额兜底到 0（accountId={}, 应补扣={}, 实补扣={}, 未收={}）",
                                result.accountId, remainingDeduct, deduct, remainingDeduct - deduct);
                    }
                    account.setTokenBalance(balance - deduct);
                    userAccountRepository.save(account);
                }
            }
        }));
    }

    /**
     * 从连接点参数中提取 ModelRequest
     */
    private ModelRequest extractRequest(ProceedingJoinPoint joinPoint) {
        Object[] args = joinPoint.getArgs();
        if (args.length > 0 && args[0] instanceof ModelRequest request) {
            return request;
        }
        return ModelRequest.builder().scene("UNKNOWN").build();
    }

    /**
     * 预估 Token 消耗 —— 委托 {@link TokenPricing} 统一口径。
     *
     * 视频按「档位每秒积分 × 秒数 × 换算系数（单次调用只算一条）」计价，不再固定 200；
     * 文本按提示词长度，图片 / 3D 为固定值。前端「预计消耗」读同一份价目表，
     * 保证展示值与实扣值一致。
     *
     * 注意：视频 handler 是按 count 循环逐条 invoke 的，请求参数里仍带着 count。
     * 若直接用 quote(request)，条数会被乘两次（4 条变成预付 16 条的钱），
     * 所以这里固定按「单次调用一条」计算。
     */
    /**
     * 供旁路直连 LLM 的模块（如 FlowFastRouterService）写入统一对账流水。
     * 只记账不扣余额（keySource=PLATFORM_AUDIT），绝不因余额校验阻断实时语音对话。
     */
    public void recordExternalUsage(Long userId,
                                    String scene,
                                    String model,
                                    String provider,
                                    int promptTokens,
                                    int completionTokens,
                                    String providerTaskId) {
        int total = Math.max(0, promptTokens) + Math.max(0, completionTokens);
        if (total <= 0) return;
        try {
            int tokens = tokenPricing.quoteTextByUsage(model, promptTokens, completionTokens).tokens();
            double costRmb = tokenPricing.tokensToRmb(tokens);
            Long payerId = userId;
            if (payerId == null) {
                UserAccount fallback = userAccountRepository.findSingle().orElse(null);
                payerId = fallback != null ? fallback.getId() : null;
            }
            if (payerId == null) return;
            final Long finalUserId = payerId;
            sqliteBusyRetry.executeVoid("token.record.external", () -> transactionTemplate.executeWithoutResult(status -> {
                Long classId = classStudentRepository.findByStudentId(finalUserId).stream()
                        .findFirst()
                        .map(ClassStudent::getClassId)
                        .orElse(null);
                TokenRecord record = TokenRecord.builder()
                        .userId(finalUserId)
                        .classId(classId)
                        .scene(scene != null && !scene.isBlank() ? scene : "FLOW_AGENT")
                        .tokenCount(tokens)
                        .estimated(false)
                        .keySource("PLATFORM_AUDIT")
                        .model(model)
                        .provider(provider)
                        .providerTokens(total)
                        .costRmb(costRmb)
                        .providerTaskId(providerTaskId)
                        .build();
                tokenRecordRepository.save(record);
            }));
        } catch (Exception e) {
            log.warn("Failed to record external LLM usage (model={}, scene={}): {}", model, scene, e.getMessage());
        }
    }

    private static String resolveModel(ModelRequest request, ModelResponse response) {
        if (response.getModel() != null && !response.getModel().isBlank()) return response.getModel();
        if (request != null && request.getParams() != null && request.getParams().get("model") != null) {
            String m = request.getParams().get("model").toString().trim();
            if (!m.isEmpty()) return m;
        }
        return null;
    }

    private static Integer resolveProviderTokens(ModelResponse response) {
        int p = response.getPromptTokens() == null ? 0 : response.getPromptTokens();
        int c = response.getCompletionTokens() == null ? 0 : response.getCompletionTokens();
        return (p + c) > 0 ? (p + c) : null;
    }

    private int estimateCost(ModelRequest request) {
        if (request != null && request.getModality() == Modality.VIDEO) {
            return tokenPricing.quoteVideoPerCall(request).tokens();
        }
        return tokenPricing.quote(request).tokens();
    }

    private record DeductResult(Long accountId, long tempUsed, long permUsed) {}
}