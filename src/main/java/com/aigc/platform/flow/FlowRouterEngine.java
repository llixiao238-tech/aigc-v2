package com.aigc.platform.flow;

import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.Map;

/**
 * Flow 语音画布指令路由引擎抽象插槽。
 * 默认生产实现为级联 v4.6（Qwen ASR Realtime + Qwen4-35B-A3B，{@link FlowFastRouterService}），
 * 预留未来原生全双工/Omni Realtime 引擎无缝热插拔能力。
 */
public interface FlowRouterEngine {

    /** 引擎标识（如 "cascade-v4.6" / "omni-realtime"） */
    String getEngineId();

    /** 是否原生支持端到端音频输入 */
    boolean supportsNativeAudio();

    /** 预热系统提示词与静态工具前缀缓存 */
    Map<String, Object> warmup();

    /** 非流式单轮路由 */
    FlowFastRouterService.FlowRouteResponse route(Long projectId, FlowFastRouterService.FlowRouteRequest req);

    /** 逐工具 SSE 流式快轨 */
    void routeStream(Long projectId, FlowFastRouterService.FlowRouteRequest req, SseEmitter emitter);
}
