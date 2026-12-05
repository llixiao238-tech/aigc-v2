package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.context.UserContext;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 剧本创作技能服务：平台预置三条技能（创作 / 续写 / 裂变）+ 用户自定义技能。
 * 技能是「工作流节点」——前置条件、访谈策略、提示词模板、产出形态与是否落库都可配置。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ScriptSkillService {

    private final ScriptSkillRepository repository;

    private Long requireUserId() {
        Long userId = UserContext.get();
        if (userId == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        return userId;
    }

    /** 当前用户可见且启用的技能（平台预置 + 自建） */
    @Transactional(readOnly = true)
    public List<ScriptSkill> list() {
        Long userId = requireUserId();
        List<ScriptSkill> result = new ArrayList<>();
        for (ScriptSkill skill : repository.findByOwnerIdOrIsSystemTrueOrderBySortOrderAscIdAsc(userId)) {
            if (Boolean.FALSE.equals(skill.getEnabled())) continue;
            result.add(skill);
        }
        return result;
    }

    /**
     * 解析本次生成使用的技能：优先 skillId，其次系统 code，最后回退「创作」。
     */
    @Transactional(readOnly = true)
    public ScriptSkill resolve(Long skillId, String code) {
        Long userId = requireUserId();
        if (skillId != null) {
            ScriptSkill skill = repository.findById(skillId)
                    .orElseThrow(() -> new BusinessException("NOT_FOUND", "创作技能不存在: " + skillId));
            boolean visible = Boolean.TRUE.equals(skill.getIsSystem())
                    || (skill.getOwnerId() != null && skill.getOwnerId().equals(userId));
            if (!visible) {
                throw new BusinessException("FORBIDDEN", "无权使用该创作技能");
            }
            return skill;
        }
        String normalized = code == null || code.isBlank() ? "create" : code.trim().toLowerCase(Locale.ROOT);
        return repository.findFirstByCodeAndIsSystemTrue(normalized)
                .or(() -> repository.findFirstByCodeAndIsSystemTrue("create"))
                .orElseGet(() -> ScriptSkill.builder()
                        .name("创作")
                        .code("create")
                        .promptTemplate("")
                        .interviewMode(ScriptSkill.InterviewMode.FULL)
                        .outputMode(ScriptSkill.OutputMode.OUTLINE_EPISODES)
                        .requiresBasis(false)
                        .build());
    }

    @Transactional
    public ScriptSkill create(Map<String, Object> body) {
        Long userId = requireUserId();
        ScriptSkill skill = applyFields(new ScriptSkill(), body);
        skill.setOwnerId(userId);
        skill.setIsSystem(false);
        skill.setCode(null);
        if (skill.getEnabled() == null) skill.setEnabled(true);
        skill.setCreatedAt(LocalDateTime.now());
        skill.setUpdatedAt(LocalDateTime.now());
        return repository.save(skill);
    }

    @Transactional
    public ScriptSkill update(Long id, Map<String, Object> body) {
        ScriptSkill skill = findVisible(id);
        if (Boolean.TRUE.equals(skill.getIsSystem())) {
            throw new BusinessException("READ_ONLY", "平台预置技能只读，请先新建一个自定义技能");
        }
        applyFields(skill, body);
        skill.setUpdatedAt(LocalDateTime.now());
        return repository.save(skill);
    }

    @Transactional
    public void delete(Long id) {
        ScriptSkill skill = findVisible(id);
        if (Boolean.TRUE.equals(skill.getIsSystem())) {
            throw new BusinessException("READ_ONLY", "平台预置技能不可删除");
        }
        repository.delete(skill);
    }

    private ScriptSkill findVisible(Long id) {
        ScriptSkill skill = repository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "创作技能不存在: " + id));
        Long userId = requireUserId();
        boolean visible = Boolean.TRUE.equals(skill.getIsSystem())
                || (skill.getOwnerId() != null && skill.getOwnerId().equals(userId));
        if (!visible) {
            throw new BusinessException("FORBIDDEN", "无权访问该创作技能");
        }
        return skill;
    }

    private ScriptSkill applyFields(ScriptSkill skill, Map<String, Object> body) {
        if (body == null) return validate(skill);
        if (body.containsKey("name")) skill.setName(asString(body.get("name")));
        if (body.containsKey("icon")) skill.setIcon(asString(body.get("icon")));
        if (body.containsKey("description")) skill.setDescription(asString(body.get("description")));
        if (body.containsKey("placeholder")) skill.setPlaceholder(asString(body.get("placeholder")));
        if (body.containsKey("sendLabel")) skill.setSendLabel(asString(body.get("sendLabel")));
        if (body.containsKey("promptTemplate")) skill.setPromptTemplate(asString(body.get("promptTemplate")));
        if (body.containsKey("requiresBasis")) skill.setRequiresBasis(asBoolean(body.get("requiresBasis")));
        if (body.containsKey("interviewMode")) {
            skill.setInterviewMode(parseEnum(ScriptSkill.InterviewMode.class, body.get("interviewMode"),
                    ScriptSkill.InterviewMode.FULL));
        }
        if (body.containsKey("questionHint")) skill.setQuestionHint(asString(body.get("questionHint")));
        if (body.containsKey("outputMode")) {
            skill.setOutputMode(parseEnum(ScriptSkill.OutputMode.class, body.get("outputMode"),
                    ScriptSkill.OutputMode.OUTLINE_EPISODES));
        }
        if (body.containsKey("autoPersist")) skill.setAutoPersist(asBoolean(body.get("autoPersist")));
        if (body.containsKey("enabled")) skill.setEnabled(asBoolean(body.get("enabled")));
        if (body.containsKey("sortOrder")) skill.setSortOrder(asInteger(body.get("sortOrder")));
        return validate(skill);
    }

    private ScriptSkill validate(ScriptSkill skill) {
        if (skill.getInterviewMode() == null) skill.setInterviewMode(ScriptSkill.InterviewMode.FULL);
        if (skill.getOutputMode() == null) skill.setOutputMode(ScriptSkill.OutputMode.OUTLINE_EPISODES);
        if (skill.getRequiresBasis() == null) skill.setRequiresBasis(false);
        if (skill.getAutoPersist() == null) skill.setAutoPersist(false);
        // 自动落库只对「大纲 + 分集」产出有意义
        if (skill.getOutputMode() != ScriptSkill.OutputMode.OUTLINE_EPISODES) skill.setAutoPersist(false);
        if (skill.getName() == null || skill.getName().isBlank()) {
            throw new BusinessException("INVALID", "技能名称不能为空");
        }
        if (skill.getPromptTemplate() == null || skill.getPromptTemplate().isBlank()) {
            throw new BusinessException("INVALID", "任务提示词模板不能为空");
        }
        if (skill.getSendLabel() == null || skill.getSendLabel().isBlank()) {
            skill.setSendLabel(skill.getName());
        }
        return skill;
    }

    private <E extends Enum<E>> E parseEnum(Class<E> type, Object value, E fallback) {
        if (value == null) return fallback;
        try {
            return Enum.valueOf(type, String.valueOf(value).trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            return fallback;
        }
    }

    private String asString(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private Integer asInteger(Object value) {
        if (value == null) return null;
        try {
            return Integer.valueOf(String.valueOf(value));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private Boolean asBoolean(Object value) {
        if (value == null) return null;
        if (value instanceof Boolean b) return b;
        return Boolean.parseBoolean(String.valueOf(value));
    }

    /** 首次启动写入平台预置技能（已有系统技能则跳过） */
    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void seedDefaults() {
        if (repository.countByIsSystemTrue() > 0) return;
        log.info("Seeding default script skills ...");

        repository.save(ScriptSkill.builder()
                .code("create")
                .name("创作")
                .icon("sparkles")
                .description("AI 先提问确认方向，再产出剧情大纲与若干分集剧本")
                .placeholder("说说你想写的故事；AI 会先提问确认剧情方向…")
                .sendLabel("生成剧本")
                .promptTemplate("""
                        1. 先输出「剧情大纲」：世界观一句话、主线走向、主要人物弧光、3-6 条分集梗概；
                        2. 再输出若干集分集剧本（默认 {{episodeCount}} 集），每集以「第N集：标题」开头；
                        3. 每集约 800-1200 字，剧情紧凑、有完整的起承转合，结尾留悬念；
                        4. 场景、动作与人物对白清晰，可直接用于分镜拆解；
                        5. 直接输出正文，不要解释，不要使用 markdown 代码块。
                        """)
                .requiresBasis(false)
                .interviewMode(ScriptSkill.InterviewMode.FULL)
                .questionHint("从零搭建剧情，覆盖故事方向、故事线、故事起点与主体范围")
                .outputMode(ScriptSkill.OutputMode.OUTLINE_EPISODES)
                .autoPersist(true)
                .isSystem(true)
                .enabled(true)
                .sortOrder(0)
                .createdAt(LocalDateTime.now())
                .updatedAt(LocalDateTime.now())
                .build());

        repository.save(ScriptSkill.builder()
                .code("continue")
                .name("续写")
                .icon("pen")
                .description("基于已有剧情大纲与分集，续写若干分集剧本")
                .placeholder("补充续写方向（可选），例如：让主角在下一场迎来反转…")
                .sendLabel("续写剧本")
                .promptTemplate("""
                        1. 承接项目已有剧情与分集，续写 2-3 集分集剧本，每集以「第N集：标题」开头；
                        2. 不重复已有剧情，保持人物状态、悬念与情绪连贯，结尾留钩子；
                        3. 每集约 800-1200 字，场景、动作与人物对白清晰，可直接用于分镜拆解；
                        4. 直接输出剧本正文，不要解释，不要使用 markdown 代码块。
                        """)
                .requiresBasis(true)
                .interviewMode(ScriptSkill.InterviewMode.BRIEF)
                .questionHint("只确认续写侧重与节奏（紧接上一集 / 跳过一段时间 / 强化支线）")
                .outputMode(ScriptSkill.OutputMode.EPISODES)
                .autoPersist(false)
                .isSystem(true)
                .enabled(true)
                .sortOrder(1)
                .createdAt(LocalDateTime.now())
                .updatedAt(LocalDateTime.now())
                .build());

        repository.save(ScriptSkill.builder()
                .code("adapt")
                .name("裂变")
                .icon("shuffle")
                .description("对项目已有分集做裂变：拆解或衍生出若干新分集剧本")
                .placeholder("补充裂变要求（可选），例如：把这一集拆成三集、强化支线…")
                .sendLabel("裂变剧本")
                .promptTemplate("""
                        1. 对项目已有分集做「裂变」：把一个已有分集拆解为 2-3 个新分集，或从已有分集衍生支线，每集以「第N集：标题」开头；
                        2. 保留原有人物关系与世界观，不改变已经发生的关键剧情，只做拆分、补写与延展；
                        3. 每集约 800-1200 字，节奏更紧，结尾留钩子；
                        4. 直接输出剧本正文，不要解释，不要使用 markdown 代码块。
                        """)
                .requiresBasis(true)
                .interviewMode(ScriptSkill.InterviewMode.BRIEF)
                .questionHint("只确认裂变方式：整集拆分 / 衍生支线 / 强化某条人物线")
                .outputMode(ScriptSkill.OutputMode.EPISODES)
                .autoPersist(false)
                .isSystem(true)
                .enabled(true)
                .sortOrder(2)
                .createdAt(LocalDateTime.now())
                .updatedAt(LocalDateTime.now())
                .build());

        log.info("Default script skills seeded");
    }
}
