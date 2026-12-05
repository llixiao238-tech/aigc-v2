package com.aigc.platform.account;

/**
 * 自定义模型端点地址拼接（协议模板）
 *
 * Base URL 模式：按协议拼接标准路径；
 * 完整 URL 模式：直接使用用户填写的地址（查询地址按其形态推导）。
 */
public final class CustomModelUrls {

    private CustomModelUrls() {
    }

    /** 提交地址 */
    public static String submit(String protocol, String url, boolean fullUrl, String modelId) {
        String u = trimTrailingSlash(url);
        if (fullUrl) return u;
        return switch (protocol == null ? "" : protocol) {
            case "openai-images" -> u + "/images/generations";
            case "openai-text" -> u + "/chat/completions";
            case "ark-tasks" -> u + "/contents/generations/tasks";
            case "tokenhub-tasks" -> u + tokenhubSubmitPath(modelId);
            case "openai-video-tasks" -> u + "/video/generations";
            case "compshare-minimax" -> u + "/minimax/v2/video_generation";
            case "hunyuan-tasks" -> u + "/submit";
            default -> u;
        };
    }

    /** 查询地址（任务式协议） */
    public static String query(String protocol, String url, boolean fullUrl, String modelId, String taskId) {
        String submit = submit(protocol, url, fullUrl, modelId);
        return switch (protocol == null ? "" : protocol) {
            case "ark-tasks", "openai-video-tasks" -> submit + "/" + taskId;
            case "compshare-minimax" -> compshareQueryUrl(submit, taskId);
            case "tokenhub-tasks" -> tokenhubQueryUrl(submit, taskId);
            case "hunyuan-tasks" -> submit.endsWith("/submit")
                    ? submit.substring(0, submit.length() - "/submit".length()) + "/query"
                    : submit + "/query";
            default -> submit;
        };
    }

    /**
     * 优云智算查询地址：提交路径 .../video_generation -> .../query/video_generation/{id}
     */
    private static String compshareQueryUrl(String submit, String taskId) {
        String marker = "/video_generation";
        if (submit.endsWith(marker)) {
            return submit.substring(0, submit.length() - marker.length())
                    + "/query" + marker + "/" + taskId;
        }
        return submit + "/" + taskId;
    }

    /**
     * TokenHub 提交路径（按模型名推断端点组，与官方文档对齐）：
     * - 含 vega → WAND：/v1/wand/vega-videos/tasks
     * - 含 h3 → MiniMax V2（content 数组）：/v1/wand/minimax-video-v2/generation
     * - 其余（v2.3 / v2.3-fast）→ MiniMax V1（扁平参数）：/v1/wand/minimax-video/generation
     */
    public static String tokenhubSubmitPath(String modelId) {
        String m = modelId == null ? "" : modelId.toLowerCase();
        if (m.contains("vega")) return "/v1/wand/vega-videos/tasks";
        if (m.contains("h3")) return "/v1/wand/minimax-video-v2/generation";
        return "/v1/wand/minimax-video/generation";
    }

    /** TokenHub 查询地址：提交地址 /generation → /tasks/{id}；以 /tasks 结尾 → 直接追加 /{id} */
    private static String tokenhubQueryUrl(String submit, String taskId) {
        if (submit.endsWith("/generation")) {
            return submit.substring(0, submit.length() - "/generation".length()) + "/tasks/" + taskId;
        }
        return submit + "/" + taskId;
    }

    private static String trimTrailingSlash(String url) {
        String u = url == null ? "" : url.trim();
        while (u.endsWith("/")) {
            u = u.substring(0, u.length() - 1);
        }
        return u;
    }
}