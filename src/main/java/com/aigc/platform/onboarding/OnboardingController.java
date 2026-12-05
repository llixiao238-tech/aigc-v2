package com.aigc.platform.onboarding;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.context.UserContext;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * 新手引导进度接口
 */
@RestController
@RequestMapping("/api/onboarding")
@RequiredArgsConstructor
public class OnboardingController {

    private final OnboardingService onboardingService;

    @GetMapping("/progress")
    public Map<String, Object> progress() {
        return onboardingService.getProgress(requireUser());
    }

    @PostMapping("/progress/{stepKey}/skip")
    public Map<String, Object> skip(@PathVariable String stepKey) {
        return onboardingService.skip(requireUser(), stepKey);
    }

    private Long requireUser() {
        Long userId = UserContext.get();
        if (userId == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        return userId;
    }
}
