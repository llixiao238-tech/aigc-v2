package com.aigc.platform.workshop;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * 演示数据控制器：一键生成短剧专业化能力演示案例。
 */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/workshop")
public class DemoController {

    private final DemoSeedService demoSeedService;

    /**
     * 创建/复用一个演示项目，覆盖专业分镜、设定集、配音字幕全链路。
     * 幂等：同名演示项目已存在时直接复用其分集与设定。
     */
    @PostMapping("/demo/professional-case")
    public Map<String, Object> seedProfessionalCase() {
        return demoSeedService.seedProfessionalCase();
    }
}
