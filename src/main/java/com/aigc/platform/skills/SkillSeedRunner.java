package com.aigc.platform.skills;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * 技能库导入：把打包在 resources/skills/skills-catalog.json 的快照写入数据库。
 *
 * <p>幂等：按 externalId / (skill, 参考名) 更新，重复启动不会产生重复数据；
 * 快照里参考正文为空时不会覆盖数据库中已有的正文。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SkillSeedRunner implements ApplicationRunner {

    private final SkillLibraryRepository skillRepository;
    private final SkillReferenceRepository referenceRepository;
    private final ObjectMapper objectMapper = new ObjectMapper();

    /** 外部快照路径（可选）：优先于打包快照，便于更新数据时只传文件、不重发 jar */
    @Value("${app.skills.seed-path:}")
    private String seedPath;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        Resource resource = resolveResource();
        if (resource == null) {
            log.info("Skill library snapshot not bundled, skip seeding");
            return;
        }
        try (InputStream is = resource.getInputStream()) {
            JsonNode root = objectMapper.readTree(is);
            if (!root.isArray()) {
                log.warn("Skill library snapshot has unexpected format, skip seeding");
                return;
            }
            int created = 0;
            int updated = 0;
            int refs = 0;
            for (JsonNode node : root) {
                String externalId = text(node, "externalId");
                if (externalId.isEmpty()) {
                    continue;
                }
                SkillLibraryItem item = skillRepository.findByExternalId(externalId).orElse(null);
                boolean isNew = item == null;
                if (isNew) {
                    item = SkillLibraryItem.builder().externalId(externalId).build();
                    created++;
                } else {
                    updated++;
                }
                item.setSkillKey(text(node, "skillKey"));
                item.setName(text(node, "name"));
                item.setDescription(text(node, "description"));
                item.setCategoryId(text(node, "categoryId"));
                // 来源站点的 catch_all 是"未归类"桶，直接显示"全部"会和筛选栏的全量入口重名
                String categoryName = text(node, "categoryName");
                if ("catch_all".equals(item.getCategoryId())) {
                    categoryName = "其他";
                }
                item.setCategoryName(categoryName);
                item.setAuthorName(text(node, "authorName"));
                item.setAuthorAvatar(text(node, "authorAvatar"));
                item.setInputHint(text(node, "inputHint"));
                item.setCoverUrl(text(node, "coverUrl"));
                item.setModelTags(text(node, "modelTags"));
                item.setStats(text(node, "stats"));
                item.setSourceUrl(text(node, "sourceUrl"));
                item.setPublishedAt(node.path("publishedAt").isNumber() ? node.path("publishedAt").asLong() : null);
                String content = text(node, "contentMd");
                if (!content.isEmpty()) {
                    item.setContentMd(content);
                }
                item.setUpdatedAt(LocalDateTime.now());

                JsonNode refsNode = node.path("references");
                int tokenSum = 0;
                Set<String> refNames = new HashSet<>();
                if (refsNode.isArray()) {
                    int refIndex = 0;
                    for (JsonNode refNode : refsNode) {
                        String refName = text(refNode, "name");
                        if (refName.isEmpty()) {
                            continue;
                        }
                        refNames.add(refName);
                        int tokenEstimate = refNode.path("tokenEstimate").asInt(0);
                        tokenSum += tokenEstimate;
                        SkillReferenceItem ref = referenceRepository
                                .findBySkillExternalIdAndName(externalId, refName).orElse(null);
                        if (ref == null) {
                            ref = SkillReferenceItem.builder()
                                    .skillExternalId(externalId)
                                    .name(refName)
                                    .build();
                        }
                        ref.setPath(text(refNode, "path"));
                        ref.setTokenEstimate(tokenEstimate);
                        ref.setSortOrder(refIndex++);
                        String refContent = text(refNode, "contentMd");
                        if (!refContent.isEmpty()) {
                            ref.setContentMd(refContent);
                            ref.setLoaded(true);
                        }
                        referenceRepository.save(ref);
                        refs++;
                    }
                }
                // 快照里已不存在的旧参考（例如英文文件名换成中文展示名）一并清理
                List<SkillReferenceItem> existingRefs =
                        referenceRepository.findBySkillExternalIdOrderBySortOrderAsc(externalId);
                for (SkillReferenceItem old : existingRefs) {
                    if (!refNames.contains(old.getName())) {
                        referenceRepository.delete(old);
                    }
                }
                item.setRefCount(refNames.size());
                item.setTokenEstimate(tokenSum);
                skillRepository.save(item);
            }
            log.info("Skill library seeded: created={}, updated={}, references={}", created, updated, refs);
        } catch (Exception e) {
            log.error("Skill library seeding failed: {}", e.getMessage(), e);
        }
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return value.isMissingNode() || value.isNull() ? "" : value.asText("");
    }

    private Resource resolveResource() {
        if (seedPath != null && !seedPath.isBlank() && Files.exists(Path.of(seedPath))) {
            log.info("Skill library snapshot: external file {}", seedPath);
            return new FileSystemResource(seedPath);
        }
        ClassPathResource bundled = new ClassPathResource("skills/skills-catalog.json");
        return bundled.exists() ? bundled : null;
    }
}
