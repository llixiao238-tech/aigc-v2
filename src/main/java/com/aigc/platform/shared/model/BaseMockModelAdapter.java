package com.aigc.platform.shared.model;

/**
 * Mock 模型适配器公共逻辑
 */
public abstract class BaseMockModelAdapter implements ModelAdapter {

    @Override
    public ModelResponse invoke(ModelRequest request) {
        try {
            Thread.sleep(500); // 模拟调用延迟
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }

        return switch (request.getModality()) {
            case TEXT -> ModelResponse.builder()
                    .content(generateMockTextResponse(request))
                    .tokenCount(estimateTextTokens(request.getPrompt()))
                    .estimated(true)
                    .providerTaskId("mock-text-" + System.currentTimeMillis())
                    .build();
            case IMAGE -> ModelResponse.builder()
                    .content("mock://image/" + System.currentTimeMillis() + ".png")
                    .tokenCount(50)
                    .estimated(true)
                    .providerTaskId("mock-image-" + System.currentTimeMillis())
                    .build();
            case VIDEO -> ModelResponse.builder()
                    .content("mock://video/" + System.currentTimeMillis() + ".mp4")
                    .tokenCount(200)
                    .estimated(true)
                    .providerTaskId("mock-video-" + System.currentTimeMillis())
                    .build();
            case THREED -> ModelResponse.builder()
                    .content("{\"glbFileRef\":\"mock://3d/" + System.currentTimeMillis() + ".glb\",\"previewFileRef\":\"\"}")
                    .tokenCount(200)
                    .estimated(true)
                    .providerTaskId("mock-3d-" + System.currentTimeMillis())
                    .build();
            case AUDIO -> ModelResponse.builder()
                    .content("mock://audio/" + System.currentTimeMillis() + ".mp3")
                    .tokenCount(120)
                    .estimated(true)
                    .providerTaskId("mock-audio-" + System.currentTimeMillis())
                    .build();
        };
    }

    @Override
    public String getProviderKey() {
        return "mock";
    }

    /**
     * 生成 Mock 文本响应
     */
    private String generateMockTextResponse(ModelRequest request) {
        String scene = request.getScene() != null ? request.getScene() : "unknown";

        return switch (scene) {
            case "PARSE_PROJECT" -> """
                    {
                      "synopsis": {
                        "worldview": "一个架空幻想世界，魔法与科技并存",
                        "factions": [{"name":"联邦","desc":"崇尚科技的统一政权"},{"name":"自由城","desc":"魔法师的自治联盟"}],
                        "plot": "主人公在联邦与自由城的冲突中寻找真相",
                        "conflict": "科技与魔法的根本对立"
                      },
                      "settings": [
                        {"category":"ROLE","name":"主角","description":"年轻的魔导技师，身世神秘"},
                        {"category":"ROLE","name":"导师","description":"自由城的长老，魔法大师"},
                        {"category":"SCENE","name":"联邦首都","description":"钢铁与蒸汽的都市"},
                        {"category":"SCENE","name":"自由城","description":"悬浮于云端的魔法之城"},
                        {"category":"PROP","name":"魔导核心","description":"融合魔法与科技的关键道具"}
                      ]
                    }
                    """;
            case "SPLIT_STORYBOARD" -> """
                    {
                      "shots": [
                        {"order":1,"description":"【标签描述】\\n站位：主角立于实验台前，侧身朝向镜头\\n机位：中景，平视\\n轴线：主角-实验台-镜头保持同一轴线\\n动作末状态：主角双手捧起发光的魔导核心\\n光效继承：承接开场冷蓝实验室光\\n连续性确认：与下一镜导师入画方向一致\\n禁止：禁止出现魔法粒子特效\\n【时间轴】时长：10秒\\n0-5秒：主角在实验台前研究魔导核心，灯火微亮\\n5-10秒：主角双手捧起核心，核心发出光芒照亮面部","prompt":"【标签描述】\\n站位：主角立于实验台前，侧身朝向镜头\\n机位：中景，平视\\n轴线：主角-实验台-镜头保持同一轴线\\n动作末状态：主角双手捧起发光的魔导核心\\n光效继承：承接开场冷蓝实验室光\\n连续性确认：与下一镜导师入画方向一致\\n禁止：禁止出现魔法粒子特效\\n【时间轴】时长：10秒\\n0-5秒：主角在实验台前研究魔导核心，灯火微亮\\n5-10秒：主角双手捧起核心，核心发出光芒照亮面部","matchedTags":["主角","魔导核心","联邦首都"]},
                        {"order":2,"description":"【标签描述】\\n站位：导师悬浮于窗外，面朝室内\\n机位：近景，仰拍\\n轴线：导师-窗口-主角保持同一轴线\\n动作末状态：导师抬手示意主角前来\\n光效继承：承接上一镜核心光芒转为暖金\\n连续性确认：导师从画面右侧入画，与上镜主角视线衔接\\n禁止：禁止出现飞行道具\\n【时间轴】时长：8秒\\n0-4秒：导师悬浮于窗外，魔法光芒环绕周身\\n4-8秒：导师抬手示意，主角抬头望向窗外","prompt":"【标签描述】\\n站位：导师悬浮于窗外，面朝室内\\n机位：近景，仰拍\\n轴线：导师-窗口-主角保持同一轴线\\n动作末状态：导师抬手示意主角前来\\n光效继承：承接上一镜核心光芒转为暖金\\n连续性确认：导师从画面右侧入画，与上镜主角视线衔接\\n禁止：禁止出现飞行道具\\n【时间轴】时长：8秒\\n0-4秒：导师悬浮于窗外，魔法光芒环绕周身\\n4-8秒：导师抬手示意，主角抬头望向窗外","matchedTags":["导师","自由城"]},
                        {"order":3,"description":"【标签描述】\\n站位：主角与导师对坐于桌两侧\\n机位：中近景，过肩拍\\n轴线：主角-桌-导师保持180度轴线\\n动作末状态：两人同时看向桌上的魔导核心\\n光效继承：承接上镜暖金光转为室内暖黄\\n连续性确认：桌面核心与上镜核心一致\\n禁止：禁止出现对话字幕\\n【时间轴】时长：12秒\\n0-5秒：两人对坐，桌上放着魔导核心，氛围沉静\\n5-10秒：导师指向核心低声讲述，主角凝神倾听\\n10-12秒：两人同时看向核心，核心微微发光","prompt":"【标签描述】\\n站位：主角与导师对坐于桌两侧\\n机位：中近景，过肩拍\\n轴线：主角-桌-导师保持180度轴线\\n动作末状态：两人同时看向桌上的魔导核心\\n光效继承：承接上镜暖金光转为室内暖黄\\n连续性确认：桌面核心与上镜核心一致\\n禁止：禁止出现对话字幕\\n【时间轴】时长：12秒\\n0-5秒：两人对坐，桌上放着魔导核心，氛围沉静\\n5-10秒：导师指向核心低声讲述，主角凝神倾听\\n10-12秒：两人同时看向核心，核心微微发光","matchedTags":["主角","导师","魔导核心"]}
                      ]
                    }
                    """;
            default -> """
                    {"content":"这是Mock模型生成的文本内容","prompt":"%s"}
                    """.formatted(request.getPrompt() != null ? request.getPrompt().substring(0, Math.min(50, request.getPrompt().length())) : "");
        };
    }

    private int estimateTextTokens(String text) {
        if (text == null || text.isEmpty()) return 10;
        return Math.max(10, text.length() / 2);
    }
}
