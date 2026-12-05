package com.aigc.platform.workshop;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * 短剧专业化接口：剧本评估 / 角色三视图 / 音色档案 / 配音 / 字幕。
 */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/workshop")
public class ProfessionalController {

    private final ProfessionalService professionalService;

    /* ============================ 剧本评估 ============================ */

    @PostMapping("/scripts/{scriptId}/evaluate")
    public Map<String, Object> evaluateScript(@PathVariable Long scriptId,
                                              @RequestBody(required = false) Map<String, Object> body) {
        String model = body == null ? null : asString(body.get("model"));
        return professionalService.evaluateScript(scriptId, model);
    }

    /* ============================ 角色三视图 ============================ */

    @PostMapping("/settings/{settingId}/three-view")
    public Map<String, Object> generateThreeView(@PathVariable Long settingId,
                                                 @RequestBody(required = false) Map<String, Object> body) {
        String imageSize = body == null ? null : asString(body.get("imageSize"));
        String model = body == null ? null : asString(body.get("model"));
        Project.ShowType showType = null;
        if (body != null && asString(body.get("showType")) != null) {
            try {
                showType = Project.ShowType.valueOf(asString(body.get("showType")));
            } catch (IllegalArgumentException ignored) {
                // 非法枚举按项目默认类型处理
            }
        }
        return professionalService.generateThreeView(settingId, imageSize, showType, model);
    }

    /* ============================ 音色档案 ============================ */

    @GetMapping("/projects/{projectId}/voice-profiles")
    public List<VoiceProfile> listVoiceProfiles(@PathVariable Long projectId) {
        return professionalService.listVoiceProfiles(projectId);
    }

    @PostMapping("/projects/{projectId}/voice-profiles")
    public VoiceProfile createVoiceProfile(@PathVariable Long projectId,
                                           @RequestBody Map<String, Object> body) {
        return professionalService.createVoiceProfile(projectId, body);
    }

    @PutMapping("/voice-profiles/{id}")
    public VoiceProfile updateVoiceProfile(@PathVariable Long id,
                                           @RequestBody Map<String, Object> body) {
        return professionalService.updateVoiceProfile(id, body);
    }

    @DeleteMapping("/voice-profiles/{id}")
    public Map<String, Object> deleteVoiceProfile(@PathVariable Long id) {
        professionalService.deleteVoiceProfile(id);
        return Map.of("deleted", true);
    }

    /* ============================ 配音 ============================ */

    @PostMapping("/episodes/{episodeId}/voice-over")
    public Map<String, Object> generateVoiceOver(@PathVariable Long episodeId) {
        return professionalService.generateVoiceOver(episodeId);
    }

    @GetMapping("/episodes/{episodeId}/voice-over")
    public List<Map<String, Object>> listVoiceOver(@PathVariable Long episodeId) {
        return professionalService.listVoiceOver(episodeId);
    }

    /* ============================ 字幕 ============================ */

    @PostMapping("/episodes/{episodeId}/subtitles")
    public Map<String, Object> generateSubtitle(@PathVariable Long episodeId,
                                                @RequestBody(required = false) Map<String, Object> body) {
        String styleJson = null;
        if (body != null) {
            Object style = body.get("styleJson");
            styleJson = style == null ? null : String.valueOf(style);
        }
        return professionalService.generateSubtitle(episodeId, styleJson);
    }

    @GetMapping("/episodes/{episodeId}/subtitles")
    public List<SubtitleTrack> listSubtitles(@PathVariable Long episodeId) {
        return professionalService.listSubtitles(episodeId);
    }

    private String asString(Object value) {
        if (value == null) {
            return null;
        }
        String s = String.valueOf(value).trim();
        return s.isEmpty() ? null : s;
    }
}
