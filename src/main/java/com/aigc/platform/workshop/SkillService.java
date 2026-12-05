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
 * 技能库服务：平台预置技能（只读）+ 用户自建技能。
 * 技能为纯提示词技能——提示词片段拼装进最终 prompt，推荐参数在用户未手动修改时套用。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SkillService {

    private final SkillRepository skillRepository;

    private Long requireUserId() {
        Long userId = UserContext.get();
        if (userId == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        return userId;
    }

    /** 当前用户可见技能（可按类别 / 生成类型过滤） */
    @Transactional(readOnly = true)
    public List<Skill> list(Skill.Category category, String appliesTo) {
        Long userId = requireUserId();
        String type = appliesTo == null ? "" : appliesTo.trim().toLowerCase(Locale.ROOT);
        List<Skill> result = new ArrayList<>();
        for (Skill skill : skillRepository.findVisible(userId)) {
            if (category != null && skill.getCategory() != category) continue;
            if (!type.isEmpty() && !supports(skill, type)) continue;
            result.add(skill);
        }
        return result;
    }

    private boolean supports(Skill skill, String type) {
        String applies = skill.getAppliesTo();
        if (applies == null || applies.isBlank()) return true;
        for (String token : applies.split(",")) {
            if (token.trim().toLowerCase(Locale.ROOT).equals(type)) return true;
        }
        return false;
    }

    private Skill findVisibleSkill(Long id) {
        Skill skill = skillRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "技能不存在: " + id));
        Long userId = requireUserId();
        boolean visible = Boolean.TRUE.equals(skill.getIsSystem())
                || (skill.getOwnerId() != null && skill.getOwnerId().equals(userId));
        if (!visible) {
            throw new BusinessException("FORBIDDEN", "无权访问该技能");
        }
        return skill;
    }

    @Transactional(readOnly = true)
    public List<Skill> listByIds(List<Long> ids) {
        if (ids == null || ids.isEmpty()) return List.of();
        List<Skill> result = new ArrayList<>();
        for (Long id : ids) {
            if (id == null) continue;
            skillRepository.findById(id).ifPresent(result::add);
        }
        return result;
    }

    @Transactional
    public Skill create(Map<String, Object> body) {
        Long userId = requireUserId();
        Skill skill = applyFields(new Skill(), body);
        skill.setOwnerId(userId);
        skill.setIsSystem(false);
        if (skill.getEnabled() == null) skill.setEnabled(true);
        skill.setCreatedAt(LocalDateTime.now());
        skill.setUpdatedAt(LocalDateTime.now());
        return skillRepository.save(skill);
    }

    @Transactional
    public Skill update(Long id, Map<String, Object> body) {
        Skill skill = findVisibleSkill(id);
        if (Boolean.TRUE.equals(skill.getIsSystem())) {
            throw new BusinessException("READ_ONLY", "平台预置技能只读，请先「复制为我的」再编辑");
        }
        applyFields(skill, body);
        skill.setUpdatedAt(LocalDateTime.now());
        return skillRepository.save(skill);
    }

    @Transactional
    public void delete(Long id) {
        Skill skill = findVisibleSkill(id);
        if (Boolean.TRUE.equals(skill.getIsSystem())) {
            throw new BusinessException("READ_ONLY", "平台预置技能不可删除");
        }
        skillRepository.delete(skill);
    }

    /** 复制为我的（平台预置 -> 用户可编辑副本） */
    @Transactional
    public Skill copy(Long id) {
        Skill source = findVisibleSkill(id);
        Long userId = requireUserId();
        Skill target = Skill.builder()
                .ownerId(userId)
                .name(source.getName() + "（副本）")
                .category(source.getCategory())
                .styleKey(source.getStyleKey())
                .groupName(source.getGroupName())
                .description(source.getDescription())
                .promptFragment(source.getPromptFragment())
                .defaultModel(source.getDefaultModel())
                .defaultResolution(source.getDefaultResolution())
                .defaultDuration(source.getDefaultDuration())
                .appliesTo(source.getAppliesTo())
                .isSystem(false)
                .enabled(true)
                .sortOrder(source.getSortOrder())
                .previewRef(source.getPreviewRef())
                .createdAt(LocalDateTime.now())
                .updatedAt(LocalDateTime.now())
                .build();
        return skillRepository.save(target);
    }

    private Skill applyFields(Skill skill, Map<String, Object> body) {
        if (body == null) return skill;
        if (body.containsKey("name")) skill.setName(asString(body.get("name")));
        if (body.containsKey("category") && body.get("category") != null) {
            skill.setCategory(Skill.Category.valueOf(String.valueOf(body.get("category")).toUpperCase(Locale.ROOT)));
        }
        if (body.containsKey("styleKey")) skill.setStyleKey(asString(body.get("styleKey")));
        if (body.containsKey("groupName")) skill.setGroupName(asString(body.get("groupName")));
        if (body.containsKey("description")) skill.setDescription(asString(body.get("description")));
        if (body.containsKey("promptFragment")) skill.setPromptFragment(asString(body.get("promptFragment")));
        if (body.containsKey("defaultModel")) skill.setDefaultModel(asString(body.get("defaultModel")));
        if (body.containsKey("defaultResolution")) skill.setDefaultResolution(asString(body.get("defaultResolution")));
        if (body.containsKey("defaultDuration")) skill.setDefaultDuration(asInteger(body.get("defaultDuration")));
        if (body.containsKey("appliesTo")) skill.setAppliesTo(asString(body.get("appliesTo")));
        if (body.containsKey("enabled")) skill.setEnabled(asBoolean(body.get("enabled")));
        if (body.containsKey("sortOrder")) skill.setSortOrder(asInteger(body.get("sortOrder")));
        if (body.containsKey("previewRef")) skill.setPreviewRef(asString(body.get("previewRef")));
        if (skill.getCategory() == null) skill.setCategory(Skill.Category.OTHER);
        if (skill.getGroupName() == null || skill.getGroupName().isBlank()) {
            skill.setGroupName(defaultGroupName(skill.getCategory()));
        }
        if (skill.getName() == null || skill.getName().isBlank()) {
            throw new BusinessException("INVALID", "技能名称不能为空");
        }
        if (skill.getPromptFragment() == null || skill.getPromptFragment().isBlank()) {
            throw new BusinessException("INVALID", "提示词片段不能为空");
        }
        return skill;
    }

    private String asString(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    /** 未显式指定分类名时的默认分组：平台预置统一归入「平台精选」 */
    private String defaultGroupName(Skill.Category category) {
        if (category == null || category == Skill.Category.OTHER) return "通用";
        return "平台精选";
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

    /**
     * 首次启动写入平台预置技能（只写一次；已有系统技能则跳过）。
     */
    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void seedDefaults() {
        if (skillRepository.countByIsSystemTrue() > 0) return;
        log.info("Seeding default skills ...");
        int order = 0;

        // ===== 画风族（每个 styleKey 一族） =====
        order = seed(order, "国风动漫", Skill.Category.STYLE, "guofeng",
                "新国风动漫，细腻线稿与东方配色，衣纹与发丝有手绘笔触",
                "国风动漫风格，细腻线稿，东方审美的配色与服饰纹样，画面干净通透",
                "1080P", null);
        order = seed(order, "日系赛璐璐", Skill.Category.STYLE, "anime",
                "日系 TV 动画赛璐璐，清晰描边、平涂色块与高光",
                "日系赛璐璐动画风格，清晰描边，平涂色块，适度高光，色彩明快",
                "1080P", null);
        order = seed(order, "皮克斯 3D", Skill.Category.STYLE, "pixar",
                "皮克斯式 3D 动画，圆润造型、柔和次表面散射与童趣比例",
                "皮克斯风格 3D 动画，圆润造型，柔和次表面散射，童趣比例，材质细腻",
                "1080P", null);
        order = seed(order, "写实电影", Skill.Category.STYLE, "realistic",
                "写实电影质感，真实肤色与材质，浅景深与胶片颗粒",
                "写实电影质感，真实肤色与材质，浅景深，轻微胶片颗粒，自然透视",
                "1080P", null);
        order = seed(order, "水墨丹青", Skill.Category.STYLE, "ink",
                "中国水墨，留白构图、墨色浓淡与宣纸肌理",
                "中国水墨风格，留白构图，墨色浓淡层次，宣纸肌理，笔意流畅",
                "1080P", null);
        order = seed(order, "赛博朋克", Skill.Category.STYLE, "cyberpunk",
                "赛博朋克，高饱和霓虹、潮湿街面与冷暖对撞",
                "赛博朋克风格，高饱和霓虹光，潮湿反光街面，冷暖色对撞，未来都市细节",
                "1080P", null);

        // ===== 光影 =====
        order = seed(order, "自然柔光", Skill.Category.LIGHTING, null,
                "柔和自然光，低对比、过渡细腻，适合日常与情感戏",
                "柔和自然光，低对比度，光影过渡细腻，氛围真实",
                null, null);
        order = seed(order, "电影侧逆光", Skill.Category.LIGHTING, null,
                "侧逆光勾勒轮廓，明暗对比强，戏剧感突出",
                "电影感侧逆光，轮廓光勾勒主体，明暗对比强烈，画面有戏剧张力",
                null, null);
        order = seed(order, "霓虹氛围光", Skill.Category.LIGHTING, null,
                "霓虹与彩色光源交织，适合夜戏与赛博题材",
                "霓虹氛围光，彩色光源交织，高光溢出，夜色氛围浓厚",
                null, null);

        // ===== 质感 =====
        order = seed(order, "细腻胶片质感", Skill.Category.TEXTURE, null,
                "胶片颗粒、轻微色差与柔和暗角，画面更有电影味",
                "细腻胶片质感，轻微颗粒与暗角，柔和色差，电影级层次",
                null, null);
        order = seed(order, "干净数字质感", Skill.Category.TEXTURE, null,
                "干净锐利的数字画面，无噪点，适合商业与广告",
                "干净锐利的数字质感，画面通透无噪点，细节清晰，商业级完成度",
                null, null);
        order = seed(order, "手绘笔触质感", Skill.Category.TEXTURE, null,
                "保留手绘笔触与纸张肌理，适合绘本与国风",
                "手绘笔触质感，保留笔刷痕迹与纸张肌理，边缘松弛自然",
                null, null);

        log.info("Default skills seeded: {}", order);
    }

    private int seed(int order, String name, Skill.Category category, String styleKey,
                     String description, String fragment, String resolution, Integer duration) {
        Skill skill = Skill.builder()
                .name(name)
                .category(category)
                .styleKey(styleKey)
                .groupName("平台精选")
                .description(description)
                .promptFragment(fragment)
                .defaultResolution(resolution)
                .defaultDuration(duration)
                .appliesTo("IMAGE,VIDEO,THREED")
                .isSystem(true)
                .enabled(true)
                .sortOrder(order)
                .createdAt(LocalDateTime.now())
                .updatedAt(LocalDateTime.now())
                .build();
        skillRepository.save(skill);
        return order + 1;
    }
}
