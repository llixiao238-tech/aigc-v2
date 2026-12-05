package com.aigc.platform.account;

import com.aigc.platform.shared.common.BusinessException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 临时 Token 服务
 * 学生申请临时 Token，从班级余额扣除，24小时过期自动回收
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class TempTokenService {

    /** 单次临时积分申请上限（BILL-07） */
    private static final long MAX_SINGLE_APPLY = 200L;

    /** 单次申请不得超过班级余额的比例（百分比） */
    private static final long MAX_SHARE_OF_CLASS_BALANCE_PERCENT = 30L;

    private final TempTokenRepository tempTokenRepository;
    private final ClassGroupRepository classGroupRepository;
    private final ClassStudentRepository classStudentRepository;
    private final UserAccountRepository userAccountRepository;
    private final TransferRecordRepository transferRecordRepository;

    /**
     * 学生申请临时 Token
     * 申请时临时 Token 加到学生余额，班级余额扣除
     */
    @Transactional
    public TempToken applyTempToken(Long userId, Long classId, Long amount, String reason) {
        UserAccount student = userAccountRepository.findById(userId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "用户不存在"));
        if (student.getRole() != UserAccount.Role.STUDENT) {
            throw new BusinessException("FORBIDDEN", "只有学生可以申请临时积分");
        }
        // 验证学生属于该班级
        if (!classStudentRepository.existsByClassIdAndStudentId(classId, userId)) {
            throw new BusinessException("FORBIDDEN", "你不属于该班级");
        }
        // BILL-07：申请额度校验 —— 正数、单次上限、占班级余额比例上限、同人仅一笔活跃申请
        if (amount == null || amount <= 0) {
            throw new BusinessException("INVALID", "申请积分必须大于 0");
        }
        if (amount > MAX_SINGLE_APPLY) {
            throw new BusinessException("OVER_LIMIT",
                    "单次临时积分申请不能超过 " + MAX_SINGLE_APPLY + " 分，请分次申请或联系教师审批");
        }
        ClassGroup group = classGroupRepository.findById(classId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "班级不存在"));
        if (group.getTokenBalance() < amount) {
            throw new BusinessException("INSUFFICIENT", "班级积分余额不足");
        }
        long classBalance = group.getTokenBalance();
        long shareLimit = classBalance * MAX_SHARE_OF_CLASS_BALANCE_PERCENT / 100L;
        if (amount > shareLimit) {
            throw new BusinessException("OVER_LIMIT",
                    "单次申请不能超过班级余额的 " + MAX_SHARE_OF_CLASS_BALANCE_PERCENT + "%（当前最多 "
                            + shareLimit + " 分）");
        }
        boolean hasActive = !tempTokenRepository
                .findByUserIdAndStatus(userId, TempToken.Status.ACTIVE).isEmpty();
        if (hasActive) {
            throw new BusinessException("ALREADY_ACTIVE",
                    "你已有一笔未过期的临时积分，请先用完或等待过期后再申请");
        }

        // 班级余额扣除
        group.setTokenBalance(group.getTokenBalance() - amount);
        group.setUpdatedAt(LocalDateTime.now());
        classGroupRepository.save(group);

        // 学生余额增加
        student.setTokenBalance(student.getTokenBalance() + amount);
        userAccountRepository.save(student);

        LocalDateTime now = LocalDateTime.now();
        TempToken tempToken = TempToken.builder()
                .userId(userId)
                .username(student.getUsername())
                .classId(classId)
                .amount(amount)
                .usedAmount(0L)
                .status(TempToken.Status.ACTIVE)
                .expiresAt(now.plusHours(24))
                .createdAt(now)
                .build();
        TempToken saved = tempTokenRepository.save(tempToken);

        // 落账本
        transferRecordRepository.save(TransferRecord.builder()
                .type(TransferRecord.Type.TEMP_TOKEN_OUT)
                .classId(classId)
                .userId(userId)
                .username(student.getUsername())
                .amount(amount)
                .note(reason != null && !reason.isBlank() ? "临时积分：" + reason : "临时积分申请")
                .operatorId(userId)
                .build());

        log.info("Temp token created: user={}, class={}, amount={}, expires={}",
                userId, classId, amount, saved.getExpiresAt());
        log.info("TEMP_TOKEN_AUDIT apply user={} class={} amount={} reason={}",
                userId, classId, amount, reason);
        return saved;
    }

    /**
     * 回收过期的临时 Token
     * 从学生余额中扣回过期未使用的额度，归还到班级余额
     */
    @Transactional
    public int recycleExpiredTokens() {
        List<TempToken> expired = tempTokenRepository
                .findByStatusAndExpiresAtBefore(TempToken.Status.ACTIVE, LocalDateTime.now());
        int count = 0;
        for (TempToken tt : expired) {
            long remaining = tt.getAmount() - tt.getUsedAmount();
            if (remaining > 0) {
                UserAccount student = userAccountRepository.findById(tt.getUserId()).orElse(null);
                if (student != null) {
                    // 从学生余额扣除剩余额度（可能不足，按实际扣）
                    long actualRefund = Math.min(remaining, student.getTokenBalance());
                    student.setTokenBalance(student.getTokenBalance() - actualRefund);
                    userAccountRepository.save(student);

                    // 归还到班级余额
                    ClassGroup group = classGroupRepository.findById(tt.getClassId()).orElse(null);
                    if (group != null) {
                        group.setTokenBalance(group.getTokenBalance() + actualRefund);
                        group.setUpdatedAt(LocalDateTime.now());
                        classGroupRepository.save(group);
                    }

                    // 落账本（仅回收了实际金额时记录）
                    if (actualRefund > 0) {
                        transferRecordRepository.save(TransferRecord.builder()
                                .type(TransferRecord.Type.TEMP_TOKEN_RECYCLE)
                                .classId(tt.getClassId())
                                .userId(tt.getUserId())
                                .username(tt.getUsername())
                                .amount(actualRefund)
                                .note("临时积分过期回收（剩余 " + remaining + "，实收 " + actualRefund + "）")
                                .build());
                    }
                    log.info("Temp token {} recycled: user={}, refund={}", tt.getId(), tt.getUserId(), actualRefund);
                }
            }
            tt.setStatus(TempToken.Status.RECYCLED);
            tt.setRecycledAt(LocalDateTime.now());
            tempTokenRepository.save(tt);
            count++;
        }
        return count;
    }

    /**
     * 获取学生的活跃临时 Token
     */
    @Transactional(readOnly = true)
    public List<TempToken> getActiveTempTokens(Long userId) {
        return tempTokenRepository.findByUserIdAndStatus(userId, TempToken.Status.ACTIVE);
    }

    /**
     * 获取学生活跃临时 Token 总额度（剩余可用）
     */
    @Transactional(readOnly = true)
    public long getActiveTempTokenBalance(Long userId) {
        return tempTokenRepository.findByUserIdAndStatus(userId, TempToken.Status.ACTIVE)
                .stream()
                .mapToLong(t -> t.getAmount() - t.getUsedAmount())
                .sum();
    }
}