package com.aigc.platform.workshop;

import com.aigc.platform.shared.task.GenerationJob;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.InputStream;
import java.util.List;

/**
 * 成品控制器
 */
@RestController
@RequiredArgsConstructor
public class OutputController {

    private final OutputService outputService;

    /**
     * 生成帧图
     */
    @PostMapping("/api/workshop/shots/{id}/generate-frame")
    public GenerationJob generateFrame(@PathVariable Long id) {
        return outputService.generateFrame(id);
    }

    /**
     * 生成视频
     */
    @PostMapping("/api/workshop/shots/{id}/generate-video")
    public GenerationJob generateVideo(@PathVariable Long id) {
        return outputService.generateVideo(id);
    }

    /**
     * 查询分镜成品列表（草稿列表）
     */
    @GetMapping("/api/workshop/shots/{id}/outputs")
    public List<Output> getOutputs(@PathVariable Long id) {
        return outputService.getOutputs(id);
    }

    /**
     * 定稿
     */
    @PutMapping("/api/workshop/outputs/{id}/finalize")
    public Output finalizeOutput(@PathVariable Long id) {
        return outputService.finalizeOutput(id);
    }

    /**
     * 成品入库（保存到资产库）
     */
    @PostMapping("/api/workshop/outputs/{id}/save-to-library")
    public Asset saveToLibrary(@PathVariable Long id) {
        return outputService.saveToLibrary(id);
    }

    /**
     * 下载成品
     */
    @GetMapping("/api/workshop/outputs/{id}/download")
    public ResponseEntity<InputStreamResource> downloadOutput(@PathVariable Long id) {
        Output output = outputService.getOutput(id);
        InputStream stream = outputService.downloadOutput(id);
        String contentType = output.getType() == Output.Type.FRAME ? "image/png" : "video/mp4";
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(contentType))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"output-" + id + "\"")
                .body(new InputStreamResource(stream));
    }
}
