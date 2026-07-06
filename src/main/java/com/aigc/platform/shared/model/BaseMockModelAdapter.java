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
                        {"order":1,"description":"主角在实验室研究魔导核心","prompt":"实验室场景，主角手持发光的魔导核心，科技感","matchedTags":["主角","魔导核心","联邦首都"]},
                        {"order":2,"description":"导师出现在窗外","prompt":"神秘老者悬浮于窗外，魔法光芒环绕","matchedTags":["导师","自由城"]},
                        {"order":3,"description":"主角与导师对话","prompt":"两人对坐，桌上放着魔导核心","matchedTags":["主角","导师","魔导核心"]}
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
