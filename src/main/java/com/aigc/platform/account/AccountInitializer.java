package com.aigc.platform.account;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 账户初始化
 * 应用启动时若无线程账户，创建默认账户
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AccountInitializer {

    private final UserAccountRepository userAccountRepository;
    private final PasswordHasher passwordHasher;

    @Value("${app.account.default-username:admin}")
    private String defaultUsername;

    @Value("${app.account.default-password:admin123}")
    private String defaultPassword;

    @Value("${app.account.initial-token-balance:1000000}")
    private Long initialTokenBalance;

    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void initDefaultAccount() {
        if (userAccountRepository.count() == 0) {
            UserAccount account = UserAccount.builder()
                    .username(defaultUsername)
                    .passwordHash(passwordHasher.hash(defaultPassword))
                    .tokenBalance(initialTokenBalance)
                    .role(UserAccount.Role.ADMIN)
                    .passwordResetRequired(Boolean.TRUE)
                    .build();
            userAccountRepository.save(account);
            log.info("Default account created: {} (token balance: {})", defaultUsername, initialTokenBalance);
        } else {
            log.info("Account already exists, skipping initialization");
        }
    }
}