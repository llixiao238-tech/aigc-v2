package com.aigc.platform.account;

import com.aigc.platform.workshop.Output;
import com.aigc.platform.workshop.OutputService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.InputStream;

/**
 * 班级作业看板接口（教师 / 管理员）
 *
 * GET /api/admin/classes/{classId}/jobs
 *   逐任务返回：学生、镜头、状态（排队/执行/成功/失败）、排队时长、执行时长、
 *   平台积分、成片引用与播放地址、失败分层原因。
 *
 * GET /api/admin/classes/{classId}/outputs/{outputId}/stream
 *   教师播放本班学生成片（学生端走项目归属校验，教师不是 owner，故单独开班级校验）。
 */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class ClassJobMonitorController {

    private final ClassJobMonitorService monitorService;
    private final RoleGuard roleGuard;
    private final OutputService outputService;

    /**
     * 逐任务看板。
     *
     * @param scope latest（默认，只看最近一次课堂） / all（全部历史） / batch（指定批次）
     * @param batch 1-based 批次序号，配合 scope=batch 使用
     */
    @GetMapping("/classes/{classId}/jobs")
    public ClassJobMonitorService.Board getClassJobs(@PathVariable Long classId,
                                                     @RequestParam(required = false) String scope,
                                                     @RequestParam(name = "batch", required = false) Integer batch,
                                                     HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return monitorService.getBoard(classId, operator, scope, batch);
    }

    @GetMapping("/classes/{classId}/outputs/{outputId}/stream")
    public ResponseEntity<InputStreamResource> streamOutput(@PathVariable Long classId,
                                                            @PathVariable Long outputId,
                                                            HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        Output output = monitorService.requireClassOutput(classId, outputId, operator);
        InputStream stream = outputService.downloadOutput(output.getId());
        String contentType = output.getType() == Output.Type.FRAME ? "image/png" : "video/mp4";
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(contentType))
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        "inline; filename=\"class-" + classId + "-output-" + outputId + "\"")
                .header(HttpHeaders.ACCEPT_RANGES, "none")
                .body(new InputStreamResource(stream));
    }
}
