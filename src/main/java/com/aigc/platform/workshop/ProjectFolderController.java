package com.aigc.platform.workshop;

import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 项目文件夹控制器（单层项目空间：多画布共享项目素材库）
 */
@RestController
@RequestMapping("/api/workshop/folders")
@RequiredArgsConstructor
public class ProjectFolderController {

    private final ProjectFolderService folderService;

    @GetMapping
    public List<Map<String, Object>> listFolders(@RequestParam(required = false) String name) {
        return folderService.listFolders(name);
    }

    @PostMapping
    public Map<String, Object> createFolder(@RequestBody(required = false) CreateFolderRequest req) {
        return folderService.createFolder(req != null ? req.getName() : null);
    }

    @GetMapping("/trash")
    public List<Map<String, Object>> listTrash() {
        return folderService.listTrash();
    }

    @GetMapping("/{folderId}")
    public Map<String, Object> getFolderDetail(@PathVariable Long folderId) {
        return folderService.getFolderDetail(folderId);
    }

    @PutMapping("/{folderId}")
    public Map<String, Object> updateFolder(@PathVariable Long folderId,
                                            @RequestBody UpdateFolderRequest req) {
        return folderService.updateFolder(
                folderId,
                req != null ? req.getName() : null,
                req != null ? req.getStatus() : null);
    }

    @DeleteMapping("/{folderId}")
    public ResponseEntity<Void> moveToTrash(@PathVariable Long folderId) {
        folderService.moveToTrash(folderId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{folderId}/restore")
    public Map<String, Object> restore(@PathVariable Long folderId) {
        return folderService.restoreFromTrash(folderId);
    }

    @DeleteMapping("/{folderId}/purge")
    public ResponseEntity<Void> purge(@PathVariable Long folderId) {
        folderService.purgeFolder(folderId);
        return ResponseEntity.noContent().build();
    }

    @Data
    public static class CreateFolderRequest {
        private String name;
    }

    @Data
    public static class UpdateFolderRequest {
        private String name;
        private Project.ProjectStatus status;
    }
}
