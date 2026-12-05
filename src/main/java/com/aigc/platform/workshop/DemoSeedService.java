package com.aigc.platform.workshop;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 短剧专业化演示案例：雨夜便利店。
 * 为当前登录用户幂等地创建一套可点击体验的数据（项目 / 分集 / 剧本 / 6 个分镜 / 设定 / 音色 / 配音 / 字幕）。
 */
@Service
@RequiredArgsConstructor
public class DemoSeedService {

    private static final String DEMO_PROJECT_NAME = "短剧专业能力演示";
    private static final String DEMO_EPISODE_NAME = "第1集 · 雨夜便利店";

    private static final String DEMO_SCRIPT = """
            第1集 · 雨夜便利店

            场景一　深夜便利店 · 外 · 雨夜
            雨下了一整夜。城市把没说完的话，都冲进了下水道。
            林小雨推门而入，雨水顺着伞骨滴落，门铃响了一声。

            场景二　便利店收银台 · 内 · 夜
            林小雨把一只湿透的信封放在台面上。
            林小雨：“老陈，这封信……是三年前寄出的。”
            老陈的手指停在收音机旋钮上，没有抬头。

            场景三　便利店收银台 · 内 · 夜
            老陈：“这台机器，只在雨夜能收到那个频道。”
            电流噪声。旋钮转过一格，沙沙声里浮出一段旧旋律。

            场景四　便利店收银台 · 内 · 夜
            林小雨：“所以你知道他还活着。”
            老陈：“我不知道。我只知道，他每年今天都会点一首歌。”

            场景五　收音机特写 · 内 · 夜
            旋钮转过的每一格，都是一个人没说出口的告别。

            场景六　便利店门外 · 外 · 凌晨
            雨停了。林小雨站在门口，回头看了一眼亮着灯的便利店。
            林小雨：“雨停了。”
            老陈：“嗯，该走了。”
            """;

    private final ProjectRepository projectRepository;
    private final ProjectService projectService;
    private final EpisodeService episodeService;
    private final EpisodeRepository episodeRepository;
    private final ScriptRepository scriptRepository;
    private final ScriptService scriptService;
    private final ShotService shotService;
    private final SettingRepository settingRepository;
    private final ScriptEvaluationRepository evaluationRepository;
    private final ProfessionalService professionalService;
    private final ProjectAccessGuard guard;

    @Transactional
    public Map<String, Object> seedProfessionalCase() {
        Long userId = guard.requireUserId();
        boolean createdProject = false;

        Project project = projectRepository.findByOwnerIdAndDeletedAtIsNullOrderByCreatedAtDesc(userId)
                .stream()
                .filter(p -> DEMO_PROJECT_NAME.equals(p.getName()))
                .findFirst()
                .orElse(null);
        if (project == null) {
            project = projectService.createProject(DEMO_PROJECT_NAME,
                    Project.AspectRatio.RATIO_9_16, Project.ShowType.LIVE_ACTION);
            createdProject = true;
        }

        Episode episode = episodeRepository.findByProjectIdOrderBySortOrderAsc(project.getId())
                .stream()
                .filter(e -> DEMO_EPISODE_NAME.equals(e.getName()))
                .findFirst()
                .orElse(null);
        if (episode == null) {
            episode = episodeService.createEpisode(project.getId(), DEMO_EPISODE_NAME, null);
        }

        Script script = scriptRepository.findByProjectIdAndScope(project.getId(), Script.Scope.PROJECT)
                .stream()
                .filter(s -> s.getTitle() != null && s.getTitle().contains("雨夜便利店"))
                .findFirst()
                .orElse(null);
        if (script == null) {
            script = scriptService.createManualScript(project.getId(), DEMO_SCRIPT,
                    Script.Scope.PROJECT, null, 1);
        }

        List<Setting> settings = settingRepository.findByProjectId(project.getId());
        if (settings.isEmpty()) {
            settings = createSettings(project.getId());
        }

        List<Shot> shots = shotService.getShots(episode.getId());
        if (shots.isEmpty()) {
            createShots(episode.getId(), project.getId(), settings);
        }

        List<VoiceProfile> profiles = professionalService.listVoiceProfiles(project.getId());
        if (profiles.isEmpty() && !settings.isEmpty()) {
            createVoiceProfiles(project.getId(), settings);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("createdProject", createdProject);
        result.put("projectId", project.getId());
        result.put("episodeId", episode.getId());
        result.put("scriptId", script.getId());
        result.put("shotCount", shotService.getShots(episode.getId()).size());
        result.put("settingCount", settingRepository.findByProjectId(project.getId()).size());
        result.put("voiceProfileCount", professionalService.listVoiceProfiles(project.getId()).size());

        // 配音 + 字幕属于确定性生成，直接准备好，打开专业工具即可看到效果
        if (professionalService.listVoiceOver(episode.getId()).isEmpty()) {
            try {
                result.put("voiceOver", professionalService.generateVoiceOver(episode.getId()).get("count"));
            } catch (Exception e) {
                result.put("voiceOver", 0);
            }
        }
        if (professionalService.listSubtitles(episode.getId()).isEmpty()) {
            try {
                result.put("subtitleVersion", professionalService.generateSubtitle(episode.getId(), null).get("version"));
            } catch (Exception e) {
                result.put("subtitleVersion", 0);
            }
        }
        // 剧本评估也预先跑一次，打开评估页即可看到 11 维评分（无模型时自动退化为启发式评分）
        if (evaluationRepository.findFirstByScriptIdOrderByVersionDesc(script.getId()).isEmpty()) {
            try {
                result.put("evaluationScore", professionalService.evaluateScript(script.getId(), null).get("totalScore"));
            } catch (Exception e) {
                result.put("evaluationScore", null);
            }
        }
        return result;
    }

    private List<Setting> createSettings(Long projectId) {
        List<Setting> list = new ArrayList<>();
        list.add(projectService.createSetting(projectId, Setting.Category.ROLE, "林小雨",
                "25 岁，便利店常客，齐耳短发，米色风衣，眼神倔强；常用一只透明长柄伞。"));
        list.add(projectService.createSetting(projectId, Setting.Category.ROLE, "老陈",
                "58 岁，便利店老板，灰白鬓角，深灰旧毛衣，右手无名指有一道旧疤。"));
        list.add(projectService.createSetting(projectId, Setting.Category.SCENE, "深夜便利店",
                "雨夜街角的 24 小时便利店，冷白灯管，玻璃门上贴满褪色海报，收银台后有一台老收音机。"));
        list.add(projectService.createSetting(projectId, Setting.Category.PROP, "旧收音机",
                "墨绿色老式收音机，旋钮磨损，天线用胶布缠过，只在雨夜能收到旧频道。"));
        return list;
    }

    private void createShots(Long episodeId, Long projectId, List<Setting> settings) {
        List<Long> settingIds = settings.stream().map(Setting::getId).toList();

        Shot shot1 = shotService.createShot(episodeId, "雨夜推门", "便利店门外，雨夜，林小雨推门而入", null);
        update(shot1.getId(), Map.ofEntries(
                Map.entry("shotSize", "全景"),
                Map.entry("cameraAngle", "平视"),
                Map.entry("cameraMove", "缓推"),
                Map.entry("composition", "对称构图"),
                Map.entry("lighting", "冷白路灯 + 便利店溢出的暖光"),
                Map.entry("colorTone", "青蓝冷调"),
                Map.entry("emotion", "压抑"),
                Map.entry("transition", "硬切"),
                Map.entry("durationSec", 6),
                Map.entry("action", "林小雨收伞进店，雨水顺着伞骨滴落，门铃响了一声"),
                Map.entry("narration", "雨下了一整夜。城市把没说完的话，都冲进了下水道。"),
                Map.entry("soundEffect", "雨声、门铃、远处车辆驶过"),
                Map.entry("bgm", "低频弦乐铺底"),
                Map.entry("settingIds", settingIds)
        ));

        Shot shot2 = shotService.createShot(episodeId, "湿透的信封", "收银台，林小雨把信放在台面上", null);
        update(shot2.getId(), Map.ofEntries(
                Map.entry("shotSize", "中景"),
                Map.entry("cameraAngle", "平视"),
                Map.entry("cameraMove", "固定"),
                Map.entry("composition", "三分法，信封压在画面下三分线"),
                Map.entry("lighting", "顶部冷白灯管"),
                Map.entry("colorTone", "冷白偏青"),
                Map.entry("emotion", "克制"),
                Map.entry("transition", "叠化"),
                Map.entry("durationSec", 8),
                Map.entry("action", "林小雨把湿透的信封推到老陈面前，指尖停了一秒"),
                Map.entry("dialogue", "林小雨：老陈，这封信……是三年前寄出的。"),
                Map.entry("soundEffect", "雨水滴落、信封摩擦台面"),
                Map.entry("bgm", "弦乐渐弱，留白"),
                Map.entry("settingIds", settingIds)
        ));

        Shot shot3 = shotService.createShot(episodeId, "收音机特写", "老陈的手指停在旋钮上", null);
        update(shot3.getId(), Map.ofEntries(
                Map.entry("shotSize", "特写"),
                Map.entry("cameraAngle", "低角度仰拍"),
                Map.entry("cameraMove", "微推"),
                Map.entry("composition", "中心构图，旋钮占画面黄金分割点"),
                Map.entry("lighting", "暖黄台灯侧光"),
                Map.entry("colorTone", "琥珀暖调"),
                Map.entry("emotion", "迟疑"),
                Map.entry("transition", "硬切"),
                Map.entry("durationSec", 5),
                Map.entry("action", "老陈的手指停在旋钮上，收音机沙沙作响"),
                Map.entry("dialogue", "老陈：这台机器，只在雨夜能收到那个频道。"),
                Map.entry("soundEffect", "电流噪声、旋钮齿轮轻响"),
                Map.entry("bgm", "环境噪声为主"),
                Map.entry("settingIds", settingIds)
        ));

        Shot shot4 = shotService.createShot(episodeId, "两个人的沉默", "过肩对话，情绪对峙", null);
        update(shot4.getId(), Map.ofEntries(
                Map.entry("shotSize", "近景"),
                Map.entry("cameraAngle", "过肩"),
                Map.entry("cameraMove", "轻微手持"),
                Map.entry("composition", "双人过肩，背景虚化"),
                Map.entry("lighting", "台灯主光 + 冷光补边"),
                Map.entry("colorTone", "冷暖对照"),
                Map.entry("emotion", "紧张"),
                Map.entry("transition", "叠化"),
                Map.entry("durationSec", 10),
                Map.entry("action", "林小雨前倾追问，老陈始终没有抬头"),
                Map.entry("dialogue", "林小雨：所以你知道他还活着。 / 老陈：我不知道。我只知道，他每年今天都会点一首歌。"),
                Map.entry("soundEffect", "呼吸声、雨声减弱"),
                Map.entry("bgm", "单音钢琴"),
                Map.entry("settingIds", settingIds)
        ));

        Shot shot5 = shotService.createShot(episodeId, "旋钮转过一格", "俯拍收音机旋钮，旧旋律响起", null);
        update(shot5.getId(), Map.ofEntries(
                Map.entry("shotSize", "大特写"),
                Map.entry("cameraAngle", "俯拍"),
                Map.entry("cameraMove", "缓推"),
                Map.entry("composition", "对角线构图"),
                Map.entry("lighting", "单点暖光"),
                Map.entry("colorTone", "墨绿 + 琥珀"),
                Map.entry("emotion", "怅然"),
                Map.entry("transition", "匹配剪辑"),
                Map.entry("durationSec", 4),
                Map.entry("action", "旋钮转过一格，指针滑过旧刻度"),
                Map.entry("narration", "旋钮转过的每一格，都是一个人没说出口的告别。"),
                Map.entry("soundEffect", "电流声里浮出旧旋律"),
                Map.entry("bgm", "旧旋律采样"),
                Map.entry("settingIds", settingIds)
        ));

        Shot shot6 = shotService.createShot(episodeId, "雨停了", "便利店门外，雨停，林小雨回头", null);
        update(shot6.getId(), Map.ofEntries(
                Map.entry("shotSize", "远景"),
                Map.entry("cameraAngle", "平视"),
                Map.entry("cameraMove", "拉远"),
                Map.entry("composition", "留白构图，人物偏左下"),
                Map.entry("lighting", "清晨微光"),
                Map.entry("colorTone", "灰蓝转暖"),
                Map.entry("emotion", "释然"),
                Map.entry("transition", "淡出"),
                Map.entry("durationSec", 7),
                Map.entry("action", "林小雨站在门口回头，便利店的灯还亮着"),
                Map.entry("dialogue", "林小雨：雨停了。 / 老陈：嗯，该走了。"),
                Map.entry("soundEffect", "屋檐滴水、卷帘门轻响"),
                Map.entry("bgm", "弦乐收束"),
                Map.entry("settingIds", settingIds)
        ));
    }

    private void update(Long shotId, Map<String, Object> fields) {
        shotService.updateShot(shotId, new LinkedHashMap<>(fields));
    }

    private void createVoiceProfiles(Long projectId, List<Setting> settings) {
        Setting roleA = settings.stream()
                .filter(s -> s.getCategory() == Setting.Category.ROLE && "林小雨".equals(s.getName()))
                .findFirst().orElse(null);
        Setting roleB = settings.stream()
                .filter(s -> s.getCategory() == Setting.Category.ROLE && "老陈".equals(s.getName()))
                .findFirst().orElse(null);

        Map<String, Object> a = new LinkedHashMap<>();
        a.put("settingId", roleA == null ? null : roleA.getId());
        a.put("voiceId", "zh-CN-female-young-clear");
        a.put("provider", "placeholder");
        a.put("speed", 1.0);
        a.put("pitch", 1.05);
        a.put("emotionDefault", "克制");
        professionalService.createVoiceProfile(projectId, a);

        Map<String, Object> b = new LinkedHashMap<>();
        b.put("settingId", roleB == null ? null : roleB.getId());
        b.put("voiceId", "zh-CN-male-old-warm");
        b.put("provider", "placeholder");
        b.put("speed", 0.92);
        b.put("pitch", 0.9);
        b.put("emotionDefault", "低沉");
        professionalService.createVoiceProfile(projectId, b);
    }
}
