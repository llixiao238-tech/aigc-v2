package com.aigc.platform.workshop;

import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * 项目画布实时事件总线（按 projectId 广播 SSE）
 * 推送任务提交/完成/失败/取消与图版本更新，替代前端 2.2s 盲轮询并避免与 graph_json 自动保存竞争。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class WorkflowSseHub {

    private final ObjectMapper objectMapper;

    private final Map<Long, CopyOnWriteArrayList<SseEmitter>> emitters = new ConcurrentHashMap<>();

    public SseEmitter subscribe(Long projectId) {
        SseEmitter emitter = new SseEmitter(0L);
        CopyOnWriteArrayList<SseEmitter> list = emitters.computeIfAbsent(projectId, k -> new CopyOnWriteArrayList<>());
        list.add(emitter);

        Runnable cleanup = () -> {
            list.remove(emitter);
            if (list.isEmpty()) {
                emitters.remove(projectId, list);
            }
        };
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(e -> cleanup.run());

        try {
            emitter.send(SseEmitter.event().name("connected").data("{\"projectId\":" + projectId + "}"));
        } catch (IOException e) {
            cleanup.run();
        }
        return emitter;
    }

    public void publish(Long projectId, String eventName, Map<String, Object> payload) {
        if (projectId == null) return;
        List<SseEmitter> list = emitters.get(projectId);
        if (list == null || list.isEmpty()) return;

        Map<String, Object> envelope = new LinkedHashMap<>();
        envelope.put("projectId", projectId);
        envelope.put("ts", System.currentTimeMillis());
        if (payload != null) {
            envelope.putAll(payload);
        }

        String json;
        try {
            json = objectMapper.writeValueAsString(envelope);
        } catch (Exception e) {
            log.warn("Workflow SSE serialize failed for event {}: {}", eventName, e.getMessage());
            return;
        }

        for (SseEmitter emitter : list) {
            try {
                emitter.send(SseEmitter.event().name(eventName).data(json));
            } catch (Exception ex) {
                list.remove(emitter);
                try {
                    emitter.complete();
                } catch (Exception ignored) {}
            }
        }
    }

    @Scheduled(fixedDelay = 20000)
    public void heartbeat() {
        for (Map.Entry<Long, CopyOnWriteArrayList<SseEmitter>> entry : emitters.entrySet()) {
            for (SseEmitter emitter : entry.getValue()) {
                try {
                    emitter.send(SseEmitter.event().comment("ping"));
                } catch (Exception e) {
                    entry.getValue().remove(emitter);
                }
            }
        }
    }
}
