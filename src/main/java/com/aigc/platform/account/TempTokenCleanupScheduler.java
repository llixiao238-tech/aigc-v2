package com.aigc.platform.account;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * 临时 Token 回收调度器
 * 每小时检查一次，回收过期的临时 Token
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class TempTokenCleanupScheduler {

    private final TempTokenService tempTokenService;

    /**
     * 每小时执行一次，回收过期临时 Token
     */
    @Scheduled(fixedRate = 3600000)
    public void cleanupExpiredTempTokens() {
        try {
            int count = tempTokenService.recycleExpiredTokens();
            if (count > 0) {
                log.info("Scheduled temp token cleanup: {} tokens recycled", count);
            }
        } catch (Exception e) {
            log.error("Error cleaning up temp tokens", e);
        }
    }
}