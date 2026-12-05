package com.aigc.platform.shared.task;

import lombok.Getter;

/**
 * 生成失败类型
 *
 * 学生侧只显示 {@link #label}（一句话类型名），供应商原始报错只在管理端排查用。
 * 分类口径来自线上真实失败记录（2026-10-20 起 499 条）：
 * 空间已满 113、模型名不被接受 54、参考素材类型/尺寸/比例 136、
 * 积分余额不足 45、供应商额度不足 22、内容审查 20、方舟欠费 13、进程重启中断 16。
 */
@Getter
public enum JobFailureKind {

    /** 学生的平台积分不够；可由老师补积分或调低分辨率/时长解决 */
    TOKEN_INSUFFICIENT("积分不足"),

    /** 参考图/视频/音频格式不支持、尺寸或宽高比越界、文件损坏 */
    BAD_REFERENCE("参考素材不合格"),

    /** 提示词或参考素材触发内容审核 */
    CONTENT_REJECTED("内容审核未通过"),

    /** 时长、分辨率、画幅等参数超出供应商允许范围 */
    INVALID_PARAM("参数超出范围"),

    /** 模型已下架，或旧节点残留的模型名不再被供应商接受 */
    MODEL_UNAVAILABLE("模型不可用"),

    /** 平台侧故障：存储已满、供应商额度耗尽/欠费、限流、超时、服务重启 */
    PLATFORM_UNAVAILABLE("平台暂时不可用"),

    /** 未能归类的失败，重试一次仍有问题需人工排查 */
    UNKNOWN("生成失败");

    private final String label;

    JobFailureKind(String label) {
        this.label = label;
    }
}
