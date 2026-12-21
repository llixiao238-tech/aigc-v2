package com.aigc.platform.account;

import com.aigc.platform.shared.common.BusinessException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 账户服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AccountService {

    private final UserAccountRepository userAccountRepository;
    private final TokenRequestRepository tokenRequestRepository;
    private final TransferRecordRepository transferRecordRepository;
    private final ClassGroupRepository classGroupRepository;
    private final ClassStudentRepository classStudentRepository;
    private final PasswordHasher passwordHasher;
    private final AuthTokenRepository authTokenRepository;

    /**
     * 登录验证
     */
    @Transactional
    public UserAccount login(String username, String password) {
        UserAccount account = userAccountRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException("AUTH_FAILED", "用户名或密码错误"));
        if (account.isDisabled()) {
            throw new BusinessException("ACCOUNT_DISABLED", "账号已被禁用，请联系管理员");
        }
        if (!passwordHasher.matches(password, account.getPasswordHash())) {
            throw new BusinessException("AUTH_FAILED", "用户名或密码错误");
        }
        account.setLastLoginAt(LocalDateTime.now());
        account = userAccountRepository.save(account);
        // 存量明文密码首次登录时自动升级为 PBKDF2 哈希，并提示修改初始密码
        if (!passwordHasher.isHashed(account.getPasswordHash())) {
            account.setPasswordHash(passwordHasher.hash(password));
            account.setPasswordResetRequired(Boolean.TRUE);
            account = userAccountRepository.save(account);
            log.info("Legacy plaintext password upgraded for user {}", account.getUsername());
        }
        return account;
    }

    /**
     * 注册新账号（默认角色 STUDENT，初始 Token 0）
     */
    @Transactional
    public UserAccount register(String username, String password) {
        if (username == null || username.trim().isEmpty()) {
            throw new BusinessException("INVALID", "用户名不能为空");
        }
        if (password == null || password.isEmpty()) {
            throw new BusinessException("INVALID", "密码不能为空");
        }
        if (username.trim().length() < 2 || username.trim().length() > 20) {
            throw new BusinessException("INVALID", "用户名长度需在 2-20 个字符之间");
        }
        if (password.length() < 6) {
            throw new BusinessException("INVALID", "密码长度不能少于 6 位");
        }
        if (userAccountRepository.findByUsername(username.trim()).isPresent()) {
            throw new BusinessException("DUPLICATE", "用户名已存在");
        }

        UserAccount account = UserAccount.builder()
                .username(username.trim())
                .passwordHash(passwordHasher.hash(password))
                .tokenBalance(1000L)
                .role(UserAccount.Role.STUDENT)
                .passwordResetRequired(Boolean.FALSE)
                .lastLoginAt(LocalDateTime.now())
                .build();
        UserAccount saved = userAccountRepository.save(account);
        log.info("User registered: {} (id={})", saved.getUsername(), saved.getId());
        return saved;
    }

    /**
     * 获取当前账户（原型阶段单用户）
     */
    @Transactional(readOnly = true)
    public UserAccount getCurrentAccount() {
        return userAccountRepository.findSingle()
                .orElseThrow(() -> new IllegalStateException("No user account found"));
    }

    /**
     * 根据 userId 获取账户
     */
    @Transactional(readOnly = true)
    public UserAccount getById(Long userId) {
        return userAccountRepository.findById(userId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "用户不存在"));
    }

    // ==================== Token 申请 ====================

    /**
     * 提交 Token 申请
     */
    @Transactional
    public TokenRequest createTokenRequest(Long userId, Long amount, String reason) {
        UserAccount account = getById(userId);

        TokenRequest request = TokenRequest.builder()
                .userId(userId)
                .username(account.getUsername())
                .amount(amount)
                .reason(reason)
                .status(TokenRequest.Status.PENDING)
                .createdAt(LocalDateTime.now())
                .build();
        return tokenRequestRepository.save(request);
    }

    /**
     * 查询自己的申请列表
     */
    @Transactional(readOnly = true)
    public List<TokenRequest> getMyRequests(Long userId) {
        return tokenRequestRepository.findByUserIdOrderByCreatedAtDesc(userId);
    }

    // ==================== Token 审批 ====================

    /**
     * 教师可审批的学生范围：自己班级内的学生；平台管理员不限
     */
    private java.util.Set<Long> accessibleStudentIds(UserAccount operator) {
        if (operator.getRole() == UserAccount.Role.ADMIN) {
            return null; // null = 不限
        }
        List<Long> ownClassIds = classGroupRepository
                .findByCreatedByOrderByCreatedAtDesc(operator.getId())
                .stream().map(ClassGroup::getId).toList();
        if (ownClassIds.isEmpty()) {
            return java.util.Set.of();
        }
        return classStudentRepository.findByClassIdIn(ownClassIds).stream()
                .map(ClassStudent::getStudentId)
                .collect(java.util.stream.Collectors.toSet());
    }

    /**
     * 查询待审批列表（教师只看自己班级学生的申请）
     */
    @Transactional(readOnly = true)
    public List<TokenRequest> getPendingRequests(UserAccount operator) {
        List<TokenRequest> list = tokenRequestRepository.findByStatusOrderByCreatedAtDesc(TokenRequest.Status.PENDING);
        return scopeRequests(list, operator);
    }

    /**
     * 查询所有申请记录（教师只看自己班级学生的申请）
     */
    @Transactional(readOnly = true)
    public List<TokenRequest> getAllRequests(UserAccount operator) {
        return scopeRequests(tokenRequestRepository.findAllByOrderByCreatedAtDesc(), operator);
    }

    private List<TokenRequest> scopeRequests(List<TokenRequest> list, UserAccount operator) {
        java.util.Set<Long> ids = accessibleStudentIds(operator);
        if (ids == null) {
            return list;
        }
        return list.stream().filter(r -> ids.contains(r.getUserId())).toList();
    }

    /**
     * 批准申请
     */
    @Transactional
    public TokenRequest approveRequest(Long requestId, Long grantedAmount, String reviewComment, UserAccount operator) {
        TokenRequest request = requireReviewable(requestId, operator);

        long finalAmount = grantedAmount != null && grantedAmount > 0 ? grantedAmount : request.getAmount();

        request.setStatus(TokenRequest.Status.APPROVED);
        request.setGrantedAmount(finalAmount);
        request.setReviewComment(reviewComment);
        request.setReviewerId(operator.getId());
        request.setReviewedAt(LocalDateTime.now());

        // 发放 Token 到申请人余额
        UserAccount applicant = getById(request.getUserId());
        applicant.setTokenBalance(applicant.getTokenBalance() + finalAmount);
        userAccountRepository.save(applicant);

        // 落账本
        transferRecordRepository.save(TransferRecord.builder()
                .type(TransferRecord.Type.REQUEST_GRANT)
                .userId(request.getUserId())
                .username(request.getUsername())
                .amount(finalAmount)
                .note(reasonOf(request))
                .operatorId(operator.getId())
                .build());

        log.info("Token request {} approved: {} tokens granted to user {} by {}",
                requestId, finalAmount, request.getUserId(), operator.getId());

        return tokenRequestRepository.save(request);
    }

    /**
     * 拒绝申请
     */
    @Transactional
    public TokenRequest rejectRequest(Long requestId, String reviewComment, UserAccount operator) {
        TokenRequest request = requireReviewable(requestId, operator);

        request.setStatus(TokenRequest.Status.REJECTED);
        request.setReviewComment(reviewComment);
        request.setReviewerId(operator.getId());
        request.setReviewedAt(LocalDateTime.now());

        return tokenRequestRepository.save(request);
    }

    /**
     * 审批前校验：申请存在、待处理、且在操作者的审批范围内
     */
    private TokenRequest requireReviewable(Long requestId, UserAccount operator) {
        TokenRequest request = tokenRequestRepository.findById(requestId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "申请不存在"));
        if (request.getStatus() != TokenRequest.Status.PENDING) {
            throw new BusinessException("INVALID_STATUS", "该申请已被处理");
        }
        java.util.Set<Long> ids = accessibleStudentIds(operator);
        if (ids != null && !ids.contains(request.getUserId())) {
            throw new BusinessException("FORBIDDEN", "只能审批自己班级学生的申请");
        }
        return request;
    }

    // ==================== 用户管理（平台管理员） ====================

    /**
     * 用户列表（ADM-03：支持用户名关键字搜索）
     */
    @Transactional(readOnly = true)
    public List<UserAccount> searchAccounts(String keyword) {
        if (keyword == null || keyword.trim().isEmpty()) {
            return userAccountRepository.findAll();
        }
        return userAccountRepository.findByUsernameContainingIgnoreCaseOrderByRoleAscUsernameAsc(keyword.trim());
    }

    /**
     * 平台管理员创建账号（教师/学生/管理员）
     */
    @Transactional
    public UserAccount createAccount(String username, String password, UserAccount.Role role, Long initialBalance) {
        if (username == null || username.trim().isEmpty()) {
            throw new BusinessException("INVALID", "用户名不能为空");
        }
        if (password == null || password.isEmpty()) {
            throw new BusinessException("INVALID", "密码不能为空");
        }
        if (username.trim().length() < 2 || username.trim().length() > 20) {
            throw new BusinessException("INVALID", "用户名长度需在 2-20 个字符之间");
        }
        if (password.length() < 6) {
            throw new BusinessException("INVALID", "密码长度不能少于 6 位");
        }
        if (userAccountRepository.findByUsername(username.trim()).isPresent()) {
            throw new BusinessException("DUPLICATE", "用户名已存在");
        }
        if (role == null) {
            role = UserAccount.Role.TEACHER;
        }
        UserAccount account = UserAccount.builder()
                .username(username.trim())
                .passwordHash(passwordHasher.hash(password))
                .tokenBalance(initialBalance != null && initialBalance > 0 ? initialBalance : 0L)
                .role(role)
                .passwordResetRequired(Boolean.TRUE)
                .build();
        UserAccount saved = userAccountRepository.save(account);
        log.info("Account created by admin: {} (role={})", saved.getUsername(), saved.getRole());
        return saved;
    }

    /**
     * 启用 / 禁用账号（ADM-03）：禁用时同步吊销该用户全部令牌
     */
    @Transactional
    public UserAccount setDisabled(Long userId, boolean disabled, UserAccount operator) {
        if (userId.equals(operator.getId())) {
            throw new BusinessException("INVALID", "不能禁用自己的账号");
        }
        UserAccount account = getById(userId);
        account.setDisabled(disabled);
        UserAccount saved = userAccountRepository.save(account);
        if (disabled) {
            authTokenRepository.deleteByUser(userId);
        }
        log.info("Account {} {} by admin {}", userId, disabled ? "disabled" : "enabled", operator.getId());
        return saved;
    }

    /**
     * 平台管理员调整用户角色
     */
    @Transactional
    public UserAccount changeRole(Long userId, UserAccount.Role newRole, UserAccount operator) {
        if (userId.equals(operator.getId())) {
            throw new BusinessException("INVALID", "不能修改自己的角色");
        }
        if (newRole == null) {
            throw new BusinessException("INVALID", "角色不能为空");
        }
        UserAccount account = getById(userId);
        account.setRole(newRole);
        UserAccount saved = userAccountRepository.save(account);
        log.info("Role of user {} changed to {} by admin {}", userId, newRole, operator.getId());
        return saved;
    }

    /**
     * 平台管理员直接给账户分配/调整积分
     * @param mode ADD 增加 / SUBTRACT 扣减 / SET 设为
     */
    @Transactional
    public UserAccount adjustBalance(Long userId, Long amount, String mode, String note, UserAccount operator) {
        if (amount == null || amount < 0) {
            throw new BusinessException("INVALID", "积分数量不能为负");
        }
        UserAccount account = getById(userId);

        long current = account.getTokenBalance() == null ? 0L : account.getTokenBalance();
        String normalizedMode = mode == null ? "ADD" : mode.trim().toUpperCase();
        long target;
        switch (normalizedMode) {
            case "SET":
                target = amount;
                break;
            case "SUBTRACT":
                target = current - amount;
                if (target < 0) {
                    throw new BusinessException("INVALID", "扣减后余额不能为负（当前 " + current + "）");
                }
                break;
            case "ADD":
            default:
                normalizedMode = "ADD";
                target = current + amount;
                break;
        }

        long delta = target - current;
        account.setTokenBalance(target);
        UserAccount saved = userAccountRepository.save(account);

        String action = normalizedMode.equals("SET") ? "设为" : (delta >= 0 ? "增加" : "扣减");
        String finalNote = note != null && !note.isBlank()
                ? note.trim()
                : "管理员" + action + " " + amount + " 积分（" + current + " → " + target + "）";
        transferRecordRepository.save(TransferRecord.builder()
                .type(TransferRecord.Type.ADMIN_ADJUST)
                .userId(account.getId())
                .username(account.getUsername())
                .amount(Math.abs(delta))
                .note(finalNote)
                .operatorId(operator.getId())
                .build());

        log.info("Admin {} adjusted balance of user {}: {} -> {}", operator.getId(), userId, current, target);
        return saved;
    }

    // ==================== 密码管理 ====================

    /**
     * 用户修改自己的密码
     */
    @Transactional
    public void changePassword(Long userId, String currentPassword, String newPassword) {
        UserAccount account = getById(userId);
        if (!passwordHasher.matches(currentPassword, account.getPasswordHash())) {
            throw new BusinessException("AUTH_FAILED", "当前密码不正确");
        }
        validatePassword(newPassword);
        account.setPasswordHash(passwordHasher.hash(newPassword));
        account.setPasswordResetRequired(Boolean.FALSE);
        userAccountRepository.save(account);
        // 改密后吊销该用户所有旧令牌，避免旧会话继续可用
        authTokenRepository.deleteByUser(userId);
        log.info("Password changed and sessions revoked for user {}", account.getUsername());
    }

    /**
     * 平台管理员重置指定用户密码（下次登录需再次修改）
     */
    @Transactional
    public void resetPassword(Long userId, String newPassword) {
        UserAccount account = getById(userId);
        validatePassword(newPassword);
        account.setPasswordHash(passwordHasher.hash(newPassword));
        account.setPasswordResetRequired(Boolean.TRUE);
        userAccountRepository.save(account);
        // 重置密码后强制目标用户重新登录
        authTokenRepository.deleteByUser(userId);
        log.info("Password reset by admin and sessions revoked for user {}", account.getUsername());
    }

    private void validatePassword(String password) {
        if (password == null || password.isEmpty()) {
            throw new BusinessException("INVALID", "密码不能为空");
        }
        if (password.length() < 6) {
            throw new BusinessException("INVALID", "密码长度不能少于 6 位");
        }
    }

    private String reasonOf(TokenRequest request) {
        String base = "积分申请审批通过";
        String reason = request.getReason();
        if (reason != null && !reason.isBlank()) {
            base += "：" + reason.trim();
        }
        return base;
    }
}