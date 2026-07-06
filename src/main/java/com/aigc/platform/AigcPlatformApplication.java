package com.aigc.platform;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * AIGC 影视漫剧创作平台 - 主应用入口
 */
@SpringBootApplication
@EnableScheduling
public class AigcPlatformApplication {

    public static void main(String[] args) {
        SpringApplication.run(AigcPlatformApplication.class, args);
    }
}
