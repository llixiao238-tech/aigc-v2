package com.aigc.platform.shared.token;

import com.aigc.platform.account.UserAccount;
import com.aigc.platform.account.UserAccountRepository;
import com.aigc.platform.shared.model.ModelAdapter;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.model.ModelResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Token 记录 AOP 切面
 * 包住 ModelAdapter.invoke()，自动记消耗 + 扣余额
 */
@Slf4j
@Aspect
@Component
@RequiredArgsConstructor
public class TokenRecorder {

    private final TokenRecordRepository tokenRecordRepository;
    private final UserAccountRepository userAccountRepository;

    /**
     * 切面包住所有 ModelAdapter 实现的 invoke 方法
     */
    @Around("execution(* com.aigc.platform.shared.model.ModelAdapter.invoke(..))")
    @Transactional
    public Object recordTokenConsumption(ProceedingJoinPoint joinPoint) throws Throwable {
        // 提取请求参数
        ModelRequest request = extractRequest(joinPoint);

        // 调用前：检查余额
        UserAccount account = userAccountRepository.findSingle()
                .orElseThrow(() -> new IllegalStateException("No user account found"));

        // 预估消耗（保守估计，实际以返回为准）
        int estimatedCost = estimateCost(request);
        if (account.getTokenBalance() < estimatedCost) {
            throw new InsufficientTokenException(
                    "Token 余额不足，当前剩余 " + account.getTokenBalance() + "，预估需要 " + estimatedCost);
        }

        // 执行模型调用
        ModelResponse response;
        try {
            response = (ModelResponse) joinPoint.proceed();
        } catch (Exception e) {
            // 供应商未成功，不扣 Token
            log.warn("Model invocation failed, no token charged: {}", e.getMessage());
            throw e;
        }

        // 成功：写 token_record + 扣减 token_balance
        int actualCost = response.getTokenCount();
        boolean estimated = response.isEstimated();

        TokenRecord record = TokenRecord.builder()
                .jobId(request.getJobId())
                .scene(request.getScene() != null ? request.getScene() : "UNKNOWN")
                .tokenCount(actualCost)
                .estimated(estimated)
                .resultFileRef(response.getContent())
                .build();
        tokenRecordRepository.save(record);

        // 扣减余额
        account.setTokenBalance(account.getTokenBalance() - actualCost);
        userAccountRepository.save(account);

        log.info("Token consumed: {} (estimated={}, jobId={}, scene={})",
                actualCost, estimated, request.getJobId(), request.getScene());

        return response;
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
     * 预估 Token 消耗（保守估计）
     */
    private int estimateCost(ModelRequest request) {
        if (request.getModality() == null) return 10;
        return switch (request.getModality()) {
            case TEXT -> Math.max(10, request.getPrompt() != null ? request.getPrompt().length() / 2 : 10);
            case IMAGE -> 50;
            case VIDEO -> 200;
        };
    }
}
