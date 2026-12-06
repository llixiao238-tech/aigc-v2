package com.aigc.platform.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * 工作台 Agent SSE 实时事件总线（按 sessionId 广播）
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AgentSseHub {

    private final ObjectMapper objectMapper;

    private final Map<Long, CopyOnWriteArrayList<SseEmitter>> emitters = new ConcurrentHashMap<>();

    public SseEmitter subscribe(Long sessionId) {
        SseEmitter emitter = new SseEmitter(0L); // 长连接，依靠心跳保活
        CopyOnWriteArrayList<SseEmitter> list = emitters.computeIfAbsent(sessionId, k -> new CopyOnWriteArrayList<>());
        list.add(emitter);

        Runnable cleanup = () -> {
            list.remove(emitter);
            if (list.isEmpty()) {
                emitters.remove(sessionId, list);
            }
        };
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(e -> cleanup.run());

        try {
            emitter.send(SseEmitter.event().name("connected").data("{\"sessionId\":" + sessionId + "}"));
        } catch (IOException e) {
            cleanup.run();
        }
        return emitter;
    }

    public void emit(Long sessionId, String eventName, Object payload) {
        if (sessionId == null) return;
        List<SseEmitter> list = emitters.get(sessionId);
        if (list == null || list.isEmpty()) return;

        String json;
        try {
            json = (payload instanceof String s) ? s : objectMapper.writeValueAsString(payload);
        } catch (Exception e) {
            log.warn("SSE serialize failed for event {}: {}", eventName, e.getMessage());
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
