package com.aigc.platform.account;

import com.aigc.platform.shared.common.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 账户服务
 */
@Service
@RequiredArgsConstructor
public class AccountService {

    private final UserAccountRepository userAccountRepository;

    /**
     * 登录验证
     */
    @Transactional(readOnly = true)
    public UserAccount login(String username, String password) {
        UserAccount account = userAccountRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException("AUTH_FAILED", "用户名或密码错误"));
        if (!account.getPasswordHash().equals(password)) {
            throw new BusinessException("AUTH_FAILED", "用户名或密码错误");
        }
        return account;
    }

    /**
     * 获取当前账户（原型阶段单用户）
     */
    @Transactional(readOnly = true)
    public UserAccount getCurrentAccount() {
        return userAccountRepository.findSingle()
                .orElseThrow(() -> new IllegalStateException("No user account found"));
    }
}
