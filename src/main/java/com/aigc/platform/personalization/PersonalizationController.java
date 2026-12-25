package com.aigc.platform.personalization;

import com.aigc.platform.personalization.PersonalizationDtos.*;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.context.UserContext;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * 个性化中心控制器（创作者品味 DNA 与记忆账本）
 *
 * <ul>
 *   <li>{@code GET    /api/personalization}                获取完整画像 + 记忆列表（懒加载不写库）</li>
 *   <li>{@code PUT    /api/personalization/profile}        更新画像（支持部分更新与显式 null 清空）</li>
 *   <li>{@code GET    /api/personalization/memories}       查询记忆列表</li>
 *   <li>{@code POST   /api/personalization/memories}       新增记忆（同正文幂等去重）</li>
 *   <li>{@code PUT    /api/personalization/memories/{id}}  编辑/置顶/启停单条记忆</li>
 *   <li>{@code DELETE /api/personalization/memories/{id}}  遗忘单条记忆</li>
 * </ul>
 */
@RestController
@RequestMapping("/api/personalization")
@RequiredArgsConstructor
public class PersonalizationController {

    private final PersonalizationService personalizationService;
    private final ObjectMapper objectMapper;

    @GetMapping
    public PersonalizationStateDto getState() {
        return personalizationService.getState(requireUser());
    }

    @PutMapping("/profile")
    public ProfileDto updateProfile(@RequestBody JsonNode rawBody) {
        if (rawBody == null || !rawBody.isObject()) {
            throw new BusinessException("INVALID", "请求体必须是 JSON 对象");
        }
        Set<String> presentFields = new LinkedHashSet<>();
        rawBody.fieldNames().forEachRemaining(presentFields::add);
        UpdateProfileRequest req;
        try {
            req = objectMapper.treeToValue(rawBody, UpdateProfileRequest.class);
        } catch (Exception e) {
            throw new BusinessException("INVALID", "画像参数格式错误: " + e.getMessage());
        }
        return personalizationService.updateProfile(requireUser(), req, presentFields);
    }

    @GetMapping("/memories")
    public List<MemoryItemDto> listMemories(
            @RequestParam(required = false) String category,
            @RequestParam(defaultValue = "false") boolean enabledOnly) {
        return personalizationService.listMemories(requireUser(), category, enabledOnly);
    }

    @PostMapping("/memories")
    public ResponseEntity<MemoryItemDto> createMemory(@RequestBody CreateMemoryRequest req) {
        PersonalizationService.CreateMemoryResult result = personalizationService.createMemory(requireUser(), req);
        HttpStatus status = result.created() ? HttpStatus.CREATED : HttpStatus.OK;
        return ResponseEntity.status(status).body(result.item());
    }

    @PutMapping("/memories/{id}")
    public MemoryItemDto updateMemory(@PathVariable Long id, @RequestBody UpdateMemoryRequest req) {
        return personalizationService.updateMemory(requireUser(), id, req);
    }

    @DeleteMapping("/memories/{id}")
    public ResponseEntity<Void> deleteMemory(@PathVariable Long id) {
        personalizationService.deleteMemory(requireUser(), id);
        return ResponseEntity.noContent().build();
    }

    private Long requireUser() {
        Long userId = UserContext.get();
        if (userId == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        return userId;
    }
}
