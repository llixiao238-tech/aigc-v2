package com.aigc.platform.personalization;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 个性化模块请求 / 响应与运行态上下文快照 DTO 集合
 */
public final class PersonalizationDtos {

    private PersonalizationDtos() {
    }

    public record ProfileDto(
            boolean enabled,
            String aestheticDna,
            String directorialVoice,
            String avoidanceRules,
            String preferredAspectRatio,
            String preferredImageModel,
            String preferredVideoModel,
            Integer preferredDurationSec,
            List<String> activeSkillIds,
            LocalDateTime updatedAt
    ) {
        public static ProfileDto defaultProfile() {
            return new ProfileDto(true, "", "", "", null, null, null, null, List.of(), null);
        }
    }

    public record MemoryItemDto(
            Long id,
            String category,
            String content,
            boolean enabled,
            boolean pinned,
            String source,
            Long sourceProjectId,
            LocalDateTime createdAt,
            LocalDateTime updatedAt
    ) {
    }

    public record PersonalizationStateDto(
            ProfileDto profile,
            List<MemoryItemDto> memories
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record UpdateProfileRequest(
            Boolean enabled,
            String aestheticDna,
            String directorialVoice,
            String avoidanceRules,
            String preferredAspectRatio,
            String preferredImageModel,
            String preferredVideoModel,
            Integer preferredDurationSec,
            List<String> activeSkillIds
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record CreateMemoryRequest(
            String category,
            String content,
            Boolean enabled,
            Boolean pinned,
            String source,
            Long sourceProjectId
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record UpdateMemoryRequest(
            String category,
            String content,
            Boolean enabled,
            Boolean pinned
    ) {
    }

    public record GenerationDefaults(
            String aspectRatio,
            String imageModel,
            String videoModel,
            Integer durationSec
    ) {
        public static final GenerationDefaults EMPTY = new GenerationDefaults(null, null, null, null);

        public boolean isEmpty() {
            return aspectRatio == null && imageModel == null && videoModel == null && durationSec == null;
        }
    }

    public record SkillIndexEntry(
            Long id,
            String externalId,
            String name,
            String skillType,
            boolean defaultActive
    ) {
    }

    public record AssetIndexEntry(
            Long id,
            String name,
            String ipKind,
            boolean pinned
    ) {
    }

    public record FlowPersonalizationBundle(
            boolean enabled,
            String aestheticDna,
            String directorialVoice,
            String avoidanceRules,
            GenerationDefaults defaults,
            List<String> activeSkillIds,
            List<MemoryItemDto> activeMemories,
            List<SkillIndexEntry> personalSkills,
            List<AssetIndexEntry> personalAssets
    ) {
        public static final FlowPersonalizationBundle EMPTY = new FlowPersonalizationBundle(
                false, "", "", "", GenerationDefaults.EMPTY,
                List.of(), List.of(), List.of(), List.of()
        );
    }
}
