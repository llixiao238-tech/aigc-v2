package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.context.UserContext;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 用户角色姿态库（3D 导演台内使用，用户级）
 * 保存 Agent 生成 / 用户收藏的姿态预设，跨项目跨设备
 */
@Slf4j
@RestController
@RequestMapping("/api/workshop/poses")
@RequiredArgsConstructor
public class UserPoseController {

    private final UserPoseRepository userPoseRepository;
    private final ObjectMapper objectMapper;

    /** 当前用户的姿态库列表 */
    @GetMapping
    public List<UserPose> list() {
        Long userId = UserContext.get();
        if (userId == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        return userPoseRepository.findByUserIdOrderByCreatedAtDesc(userId);
    }

    /** 保存姿态 { name, params: {14关节}, description? } */
    @PostMapping
    public UserPose save(@RequestBody Map<String, Object> body) {
        Long userId = UserContext.get();
        if (userId == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        String name = body.get("name") != null ? body.get("name").toString().trim() : "";
        if (name.isBlank()) {
            throw new BusinessException("EMPTY_NAME", "姿态名称不能为空");
        }
        if (body.get("params") == null || !(body.get("params") instanceof Map)) {
            throw new BusinessException("EMPTY_PARAMS", "姿态参数不能为空");
        }
        // Map.toString() 产生 Java 风格 {k=v}，必须序列化为合法 JSON 存储
        String paramsJson;
        try {
            paramsJson = objectMapper.writeValueAsString(body.get("params"));
        } catch (Exception e) {
            throw new BusinessException("BAD_PARAMS", "姿态参数格式错误");
        }
        UserPose pose = UserPose.builder()
                .userId(userId)
                .name(name)
                .params(paramsJson)
                .description(body.get("description") != null ? body.get("description").toString() : null)
                .build();
        UserPose saved = userPoseRepository.save(pose);
        log.info("UserPose saved: id={}, name={}, userId={}", saved.getId(), name, userId);
        return saved;
    }

    /** 重命名 */
    @PutMapping("/{id}")
    public UserPose rename(@PathVariable Long id, @RequestBody Map<String, String> body) {
        Long userId = UserContext.get();
        if (userId == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        UserPose pose = userPoseRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "姿态不存在"));
        if (!pose.getUserId().equals(userId)) {
            throw new BusinessException("FORBIDDEN", "只能操作自己的姿态");
        }
        String name = body.getOrDefault("name", "").trim();
        if (name.isBlank()) {
            throw new BusinessException("EMPTY_NAME", "姿态名称不能为空");
        }
        pose.setName(name);
        return userPoseRepository.save(pose);
    }

    /** 删除 */
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        Long userId = UserContext.get();
        if (userId == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        UserPose pose = userPoseRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "姿态不存在"));
        if (!pose.getUserId().equals(userId)) {
            throw new BusinessException("FORBIDDEN", "只能操作自己的姿态");
        }
        userPoseRepository.delete(pose);
        return ResponseEntity.noContent().build();
    }
}
