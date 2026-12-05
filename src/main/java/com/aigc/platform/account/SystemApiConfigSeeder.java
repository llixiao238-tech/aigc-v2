package com.aigc.platform.account;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * 系统 API 配置播种器
 *
 * 首次启动（或新增槽位）时把 application.yml 里的出厂值搬进数据库，
 * 让管理员能在页面上直接看到并修改；yml 原值保留作兜底，不删除。
 * 已有记录的槽位不覆盖，避免重启冲掉管理员改过的配置。
 */
@Slf4j
@Component
@Order(20)
@RequiredArgsConstructor
public class SystemApiConfigSeeder implements ApplicationRunner {

    private final SystemApiConfigService service;

    @Override
    public void run(ApplicationArguments args) {
        try {
            service.seedIfAbsent();
        } catch (Exception e) {
            log.error("系统 API 配置播种失败（不影响启动，运行时将回落到 application.yml）: {}", e.getMessage(), e);
        }
    }
}
