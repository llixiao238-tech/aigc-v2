package com.aigc.platform.shared.task;

import java.util.Locale;

/**
 * 把后端原始报错（平台中文提示 + 供应商 JSON）归到固定的失败类型。
 *
 * 判定顺序敏感，逐层收窄：
 * 1. 平台主动拦截 → 2. 学生积分 → 3. 内容审核 → 4. 平台侧硬故障
 * → 5. 参考素材 → 6. 参数 → 7. 模型名 → 8. 无法归类
 *
 * 第 4 条必须先于第 5、6 条：供应商对参考图的 {@code Params [Height]} 校验
 * （优云参考图像素范围 256~5760）和第 5 条重叠，靠参考图关键词兜住；
 * 而「空间已满」「欠费」等平台故障可能同时带上其他关键词，必须先判。
 */
public final class JobFailureTranslator {

    private JobFailureTranslator() {
    }

    public static JobFailureKind classify(String error) {
        if (error == null || error.isBlank()) {
            return JobFailureKind.UNKNOWN;
        }
        String text = error.toLowerCase(Locale.ROOT);

        // 1. 平台提交闸门/执行器兜底拦截（正常不会入库，兜住历史任务）
        if (text.contains("model_disabled") || text.contains("模型已暂停服务")) {
            return JobFailureKind.MODEL_UNAVAILABLE;
        }

        // 2. 学生的平台积分。平台文案为「积分余额不足，当前剩余 X，预估需要 Y」，
        //    必须排在供应商的「积分不足」之前，否则会被误判成平台欠费
        if (text.contains("积分余额不足") || text.contains("insufficient_token")) {
            return JobFailureKind.TOKEN_INSUFFICIENT;
        }

        // 3. 内容审核 / 版权 IP 拦截
        if (containsAny(text, "内容审查", "内容审核", "审核未通过", "未通过平台",
                "blocked", "违规", "敏感", "sensitive", "violation", "policy",
                "copyright", "ipinfringement", "iprerror", "ip infringement", "infringement",
                "版权", "侵权")) {
            return JobFailureKind.CONTENT_REJECTED;
        }

        // 4. 平台/供应商侧故障：改提示词、换素材都没用
        if (containsAny(text, "空间已满", "226639", "accountoverdue", "欠费",
                "interrupted by process restart", "doctype html", "上传到 zealman",
                "生成超时", "rate limit", "限流", "积分不足",
                "authenticationerror", "api key")) {
            return JobFailureKind.PLATFORM_UNAVAILABLE;
        }

        // 5. 参考素材：类型不支持、格式无法识别、尺寸或宽高比越界
        if (containsAny(text, "参考图", "参考素材", "referenceimage", "reference_image",
                "unsupportedimageformat", "无法识别", "文件可能损坏",
                "params [height", "params [width", "宽高比", "像素")) {
            return JobFailureKind.BAD_REFERENCE;
        }

        // 6. 参数越界
        if (containsAny(text, "params [", "参数", "should be in", "duration", "resolution")) {
            return JobFailureKind.INVALID_PARAM;
        }

        // 7. 供应商只认固定模型名，旧节点里残留的已下架模型会落在这里
        if (text.contains("model must be")
                || text.contains("closedendpoint")
                || text.contains("endpoint is closed")) {
            return JobFailureKind.MODEL_UNAVAILABLE;
        }

        return JobFailureKind.UNKNOWN;
    }

    /**
     * 把供应商/适配器原始报错转为去重且用户可读的中文提示。
     */
    public static String toFriendlyMessage(String rawError) {
        if (rawError == null || rawError.isBlank()) {
            return "未知错误，请稍后重试";
        }
        String cleaned = rawError.trim();
        // 剥离重复的前缀（如 "视频生成失败: 视频生成失败: ..."）
        while (true) {
            String next = cleaned
                    .replaceFirst("^(?:视频生成失败|图片生成失败|生成失败)\\s*[:：]\\s*", "")
                    .trim();
            if (next.equals(cleaned)) break;
            cleaned = next;
        }
        if (cleaned.isEmpty()) {
            return "未知错误，请稍后重试";
        }
        String lower = cleaned.toLowerCase(Locale.ROOT);
        if (containsAny(lower, "copyright", "ipinfringement", "iprerror",
                "ip infringement", "infringement", "版权", "侵权")) {
            String tag = lower.contains("ipinfringement") || lower.contains("iprerror")
                    ? "IPInfringementSuspect"
                    : "copyright";
            return "触发版权/IP 审核拦截，请去除知名动漫/影视角色名或替换受版权保护的参考图后重试（" + tag + "）";
        }
        if (classify(cleaned) == JobFailureKind.CONTENT_REJECTED) {
            return "触发内容安全审核未通过，请调整提示词或参考素材后重试";
        }
        return cleaned;
    }

    private static boolean containsAny(String text, String... keys) {
        for (String key : keys) {
            if (text.contains(key)) {
                return true;
            }
        }
        return false;
    }
}
