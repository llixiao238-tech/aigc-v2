package com.aigc.platform.flow;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Queue;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/**
 * 无状态流式 ASR WebSocket 代理（v4.6 加固版）：
 * - HTTP/1.1 固定协议 + 6s 建连超时 + 1 次瞬态自动重试（300ms 退避）
 * - UpstreamRelay 串行发送队列，彻底杜绝 JDK HttpClient Send pending 并发异常
 * - 双层零计费保活：服务端每 20s 发协议层 Ping，浏览器 <-> 服务端支持 proxy.ping/pong
 * - 1 槽位热备待命上游连接：配合 /api/flow/warmup 实现浏览器首连零等待接管
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class FlowAsrProxyHandler extends TextWebSocketHandler {

    private static final int MAX_CONNECT_RETRIES = 2;
    private static final long RETRY_BACKOFF_MS = 200L;
    private static final long KEEPALIVE_INTERVAL_SECONDS = 20L;
    static final long STANDBY_REUSE_MAX_AGE_MS = 12_000L;
    static final long STANDBY_ACCEPT_MAX_AGE_MS = 15_000L;
    static final long STANDBY_TTL_MS = 16_000L;
    private static final int DASHSCOPE_BATCHING_CLOSE_CODE = 1007;
    private static final byte[] PING_PAYLOAD = "ka".getBytes(StandardCharsets.UTF_8);

    private final FlowTraceLogger traceLogger;
    private final ObjectMapper objectMapper;

    @Value("${app.flow.dashscope-api-key:}")
    private String dashscopeApiKey;

    @Value("${app.flow.dashscope-asr-ws-url:wss://dashscope.aliyuncs.com/api-ws/v1/realtime?model=qwen3-asr-flash-realtime}")
    private String dashscopeAsrWsUrl;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofSeconds(4))
            .build();

    private final ConcurrentHashMap<String, UpstreamRelay> relays = new ConcurrentHashMap<>();
    private final AtomicReference<StandbySlot> standbyRef = new AtomicReference<>();
    private final ScheduledExecutorService heartbeatExec = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "flow-asr-heartbeat");
        t.setDaemon(true);
        return t;
    });

    {
        heartbeatExec.scheduleAtFixedRate(
                this::sendUpstreamKeepalivePings,
                KEEPALIVE_INTERVAL_SECONDS,
                KEEPALIVE_INTERVAL_SECONDS,
                TimeUnit.SECONDS
        );
    }

    @PreDestroy
    public void shutdown() {
        heartbeatExec.shutdownNow();
        StandbySlot slot = standbyRef.getAndSet(null);
        if (slot != null) {
            synchronized (slot.lock) {
                slot.dead = true;
                closeUpstreamQuietly(slot.upstream);
                slot.upstream = null;
            }
        }
        for (String sid : relays.keySet()) {
            UpstreamRelay relay = relays.remove(sid);
            if (relay != null && relay.closed.compareAndSet(false, true)) {
                relay.sendQueue.clear();
                WebSocket upstream = relay.upstream;
                relay.upstream = null;
                detachAndKillStandbySlot(relay, upstream);
                closeUpstreamQuietly(upstream);
            }
        }
    }

    private static final class QueuedPayload {
        final String payload;
        final boolean wasPreAudio;
        final boolean isAudio;

        QueuedPayload(String payload, boolean wasPreAudio, boolean isAudio) {
            this.payload = payload;
            this.wasPreAudio = wasPreAudio;
            this.isAudio = isAudio;
        }
    }

    final class UpstreamRelay {
        final String sid;
        final Object userId;
        final WebSocketSession browserSession;
        final long openedAtMs = System.currentTimeMillis();
        volatile long connectAttemptStartMs = System.currentTimeMillis();
        volatile boolean standbyHit;
        volatile boolean hasSentAudio;
        volatile boolean hasDeliveredAudio;
        volatile StandbySlot attachedStandbySlot;
        volatile String lastSessionUpdatePayload;
        volatile long handshakeReadyAtMs;
        volatile boolean hasCorpus;
        volatile int corpusLen;
        volatile String turnDetection = "unknown";
        volatile long turnStartMs;
        volatile int turnChunkCount;
        volatile long turnFirstInterimAtMs;
        volatile int turnInterimCount;
        volatile long turnCommitAtMs;
        volatile String turnLastInterim = "";
        volatile WebSocket upstream;
        final Deque<QueuedPayload> sendQueue = new ConcurrentLinkedDeque<>();
        final AtomicBoolean sending = new AtomicBoolean(false);
        final AtomicBoolean closed = new AtomicBoolean(false);
        final AtomicBoolean standbyRebuilt = new AtomicBoolean(false);

        UpstreamRelay(String sid, WebSocketSession browserSession) {
            this.sid = sid;
            this.userId = browserSession != null && browserSession.getAttributes() != null
                    ? browserSession.getAttributes().get("userId")
                    : null;
            this.browserSession = browserSession;
        }

        void resetTurnStats() {
            turnStartMs = 0L;
            turnChunkCount = 0;
            turnFirstInterimAtMs = 0L;
            turnInterimCount = 0;
            turnCommitAtMs = 0L;
            turnLastInterim = "";
        }

        void enqueue(String payload) {
            enqueue(payload, !hasSentAudio, isAudioPayload(payload));
        }

        void enqueue(String payload, boolean wasPreAudio, boolean isAudio) {
            if (closed.get()) return;
            sendQueue.offer(new QueuedPayload(payload, wasPreAudio, isAudio));
            drainSendQueue();
        }

        void drainSendQueue() {
            if (closed.get()) return;
            WebSocket ws = this.upstream;
            if (ws == null) return;
            if (!sending.compareAndSet(false, true)) return;

            QueuedPayload next = sendQueue.poll();
            if (next == null) {
                sending.set(false);
                // Re-check in case another thread offered right before clearing sending
                if (!sendQueue.isEmpty() && !closed.get() && this.upstream != null) {
                    drainSendQueue();
                }
                return;
            }

            try {
                ws.sendText(next.payload, true).whenComplete((ignored, err) -> {
                    sending.set(false);
                    if (err != null) {
                        if (!closed.get() && this.upstream == ws) {
                            if (trySilentStandbyRebuildOnSendFailure(this, ws, next, err.getMessage())) {
                                return;
                            }
                            log.warn("Flow ASR upstream sendText failed session={}: {}", sid, err.getMessage());
                            sendSafe(browserSession, "{\"type\":\"proxy.error\",\"code\":\"UPSTREAM_SEND_ERROR\",\"message\":\""
                                    + escapeJson(err.getMessage()) + "\"}");
                            cleanup(sid, browserSession, CloseStatus.SERVER_ERROR);
                        }
                    } else {
                        if (next.isAudio) {
                            hasDeliveredAudio = true;
                        }
                        drainSendQueue();
                    }
                });
            } catch (Exception ex) {
                sending.set(false);
                if (!closed.get() && this.upstream == ws) {
                    if (trySilentStandbyRebuildOnSendFailure(this, ws, next, ex.getMessage())) {
                        return;
                    }
                    log.warn("Flow ASR upstream sendText threw session={}: {}", sid, ex.getMessage());
                    sendSafe(browserSession, "{\"type\":\"proxy.error\",\"code\":\"UPSTREAM_SEND_ERROR\",\"message\":\""
                            + escapeJson(ex.getMessage()) + "\"}");
                    cleanup(sid, browserSession, CloseStatus.SERVER_ERROR);
                }
            }
        }
    }

    private static final class StandbySlot {
        final Object lock = new Object();
        final long createdAtMs = System.currentTimeMillis();
        final Queue<String> earlyMessages = new ConcurrentLinkedQueue<>();
        volatile WebSocket upstream;
        volatile boolean dead;
        volatile UpstreamRelay attachedRelay;
        volatile WebSocketSession attachedBrowser;
        volatile String attachedSid;
    }

    /**
     * 预热 1 条上游 DashScope 待命连接（仅在当前无活跃连接且无新鲜热备槽时触发）。
     * 未发任何音频帧，零 ASR 计费。
     */
    public void prewarmStandbyAsync() {
        if (dashscopeApiKey == null || dashscopeApiKey.isBlank()) return;
        if (relays.size() >= 3) return;

        StandbySlot existing = standbyRef.get();
        long now = System.currentTimeMillis();
        if (existing != null && !existing.dead && (now - existing.createdAtMs < STANDBY_REUSE_MAX_AGE_MS)) {
            return;
        }

        StandbySlot slot = new StandbySlot();
        if (!standbyRef.compareAndSet(existing, slot)) {
            return;
        }

        log.debug("Flow ASR prewarming 1 standby upstream connection");

        httpClient.newWebSocketBuilder()
                .connectTimeout(Duration.ofSeconds(4))
                .header("Authorization", "Bearer " + dashscopeApiKey.trim())
                .buildAsync(URI.create(dashscopeAsrWsUrl), new WebSocket.Listener() {
                    private final StringBuilder textBuf = new StringBuilder();

                    @Override
                    public void onOpen(WebSocket ws) {
                        UpstreamRelay relayToDrain = null;
                        boolean closeImmediately = false;
                        long connectMs = System.currentTimeMillis() - slot.createdAtMs;
                        synchronized (slot.lock) {
                            if (slot.dead || (slot.attachedRelay != null && slot.attachedRelay.closed.get())) {
                                slot.dead = true;
                                slot.attachedRelay = null;
                                slot.attachedBrowser = null;
                                slot.attachedSid = null;
                                slot.earlyMessages.clear();
                                closeImmediately = true;
                            } else {
                                slot.upstream = ws;
                                if (slot.attachedRelay != null) {
                                    slot.attachedRelay.upstream = ws;
                                    relayToDrain = slot.attachedRelay;
                                }
                            }
                        }
                        if (closeImmediately) {
                            standbyRef.compareAndSet(slot, null);
                            closeUpstreamQuietly(ws);
                            return;
                        }
                        if (relayToDrain != null) {
                            traceLogger.logBackend("asr", "asr.upstream.open", relayToDrain.sid, relayToDrain.userId,
                                    mapOf("connectMs", connectMs, "attempt", 0, "standbyHit", true));
                            relayToDrain.drainSendQueue();
                        }
                        ws.request(1);
                    }

                    @Override
                    public CompletionStage<?> onText(WebSocket ws, CharSequence data, boolean last) {
                        textBuf.append(data);
                        if (last) {
                            String full = textBuf.toString();
                            textBuf.setLength(0);
                            WebSocketSession target = null;
                            UpstreamRelay targetRelay = null;
                            synchronized (slot.lock) {
                                if (!slot.dead) {
                                    if (slot.attachedBrowser != null && slot.attachedRelay != null && !slot.attachedRelay.closed.get()) {
                                        target = slot.attachedBrowser;
                                        targetRelay = slot.attachedRelay;
                                    } else {
                                        slot.earlyMessages.offer(full);
                                    }
                                }
                            }
                            if (targetRelay != null) {
                                inspectIncomingEvent(targetRelay, full);
                            }
                            if (target != null && target.isOpen()) {
                                sendSafe(target, full);
                            }
                        }
                        ws.request(1);
                        return null;
                    }

                    @Override
                    public CompletionStage<?> onClose(WebSocket ws, int statusCode, String reason) {
                        String attachedSid;
                        WebSocketSession attachedBrowser;
                        UpstreamRelay attachedRelay;
                        synchronized (slot.lock) {
                            slot.dead = true;
                            slot.upstream = null;
                            attachedSid = slot.attachedSid;
                            attachedBrowser = slot.attachedBrowser;
                            attachedRelay = slot.attachedRelay;
                            slot.attachedSid = null;
                            slot.attachedBrowser = null;
                            slot.attachedRelay = null;
                            slot.earlyMessages.clear();
                        }
                        standbyRef.compareAndSet(slot, null);
                        if (attachedSid != null && attachedBrowser != null && attachedRelay != null) {
                            if (attachedRelay.closed.get() || attachedRelay.upstream != ws) {
                                log.debug("Flow ASR ignoring stale standby upstream close session={} code={}", attachedSid, statusCode);
                                return null;
                            }
                            if (shouldRebuildStandbyOnClose(attachedRelay, statusCode)) {
                                log.warn("Flow ASR standby upstream closed pre-audio with code={} session={}, silently rebuilding fresh upstream",
                                        statusCode, attachedSid);
                                rebuildFreshUpstreamForRelay(attachedSid, attachedBrowser, attachedRelay, ws, statusCode, reason);
                                return null;
                            }
                            if (attachedRelay.standbyRebuilt.get()) {
                                log.debug("Flow ASR ignoring old standby close while rebuild in progress session={} code={}", attachedSid, statusCode);
                                return null;
                            }
                            log.info("Flow ASR standby-attached upstream closed session={} code={} reason={}", attachedSid, statusCode, reason);
                            cleanupWithTrace(attachedSid, attachedBrowser, CloseStatus.NORMAL, "upstream", statusCode, reason);
                        } else {
                            log.debug("Flow ASR unclaimed standby upstream closed code={} reason={}", statusCode, reason);
                        }
                        return null;
                    }

                    @Override
                    public void onError(WebSocket ws, Throwable error) {
                        String attachedSid;
                        WebSocketSession attachedBrowser;
                        UpstreamRelay attachedRelay;
                        synchronized (slot.lock) {
                            slot.dead = true;
                            slot.upstream = null;
                            attachedSid = slot.attachedSid;
                            attachedBrowser = slot.attachedBrowser;
                            attachedRelay = slot.attachedRelay;
                            slot.attachedSid = null;
                            slot.attachedBrowser = null;
                            slot.attachedRelay = null;
                            slot.earlyMessages.clear();
                        }
                        standbyRef.compareAndSet(slot, null);
                        if (attachedSid != null && attachedBrowser != null && attachedRelay != null) {
                            if (attachedRelay.closed.get() || attachedRelay.standbyRebuilt.get()
                                    || (attachedRelay.upstream != ws
                                        && !(attachedRelay.upstream == null && attachedRelay.attachedStandbySlot == slot))) {
                                log.debug("Flow ASR ignoring stale standby upstream error session={}: {}", attachedSid, error.getMessage());
                                return;
                            }
                            log.warn("Flow ASR standby-attached upstream error session={}: {}", attachedSid, error.getMessage());
                            traceLogger.logBackend("asr", "asr.upstream.error", attachedSid,
                                    attachedBrowser.getAttributes().get("userId"),
                                    mapOf("attempt", 0, "standbyHit", true, "error", error.getMessage()));
                            sendSafe(attachedBrowser, "{\"type\":\"proxy.error\",\"code\":\"UPSTREAM_ERROR\",\"message\":\""
                                    + escapeJson(error.getMessage()) + "\"}");
                            cleanupWithTrace(attachedSid, attachedBrowser, CloseStatus.SERVER_ERROR, "upstream_error", 1011, error.getMessage());
                        } else {
                            log.debug("Flow ASR unclaimed standby upstream error: {}", error.getMessage());
                        }
                    }
                })
                .whenComplete((ws, err) -> {
                    if (err != null) {
                        String attachedSid;
                        WebSocketSession attachedBrowser;
                        UpstreamRelay attachedRelay;
                        synchronized (slot.lock) {
                            slot.dead = true;
                            slot.upstream = null;
                            attachedSid = slot.attachedSid;
                            attachedBrowser = slot.attachedBrowser;
                            attachedRelay = slot.attachedRelay;
                            slot.attachedSid = null;
                            slot.attachedBrowser = null;
                            slot.attachedRelay = null;
                            slot.earlyMessages.clear();
                        }
                        standbyRef.compareAndSet(slot, null);
                        if (attachedSid != null && attachedBrowser != null && attachedRelay != null) {
                            if (attachedRelay.attachedStandbySlot == slot) {
                                attachedRelay.attachedStandbySlot = null;
                            }
                            if (attachedRelay.closed.get() || !attachedBrowser.isOpen()) {
                                return;
                            }
                            log.warn("Flow ASR standby-attached handshake failed session={}: {}, retrying once with fresh upstream",
                                    attachedSid, err.getMessage());
                            traceLogger.logBackend("asr", "asr.upstream.error", attachedSid,
                                    attachedBrowser.getAttributes().get("userId"),
                                    mapOf("attempt", 0, "standbyHit", true, "elapsedMs", System.currentTimeMillis() - slot.createdAtMs, "error", err.getMessage()));
                            try {
                                heartbeatExec.schedule(
                                        () -> connectUpstreamWithRetry(attachedSid, attachedBrowser, attachedRelay, MAX_CONNECT_RETRIES),
                                        RETRY_BACKOFF_MS,
                                        TimeUnit.MILLISECONDS
                                );
                                return;
                            } catch (Exception schedEx) {
                                // fall through to error cleanup
                            }
                            sendSafe(attachedBrowser, "{\"type\":\"proxy.error\",\"code\":\"CONNECT_FAILED\",\"message\":\""
                                    + escapeJson(err.getMessage()) + "\"}");
                            cleanupWithTrace(attachedSid, attachedBrowser, CloseStatus.SERVER_ERROR, "handshake_failed", 1011, err.getMessage());
                        } else {
                            log.debug("Flow ASR standby prewarm failed: {}", err.getMessage());
                        }
                    }
                });

        // TTL cleanup for unclaimed standby slot
        heartbeatExec.schedule(() -> {
            WebSocket toClose = null;
            synchronized (slot.lock) {
                if (slot.attachedRelay == null && !slot.dead) {
                    slot.dead = true;
                    toClose = slot.upstream;
                    slot.upstream = null;
                    slot.earlyMessages.clear();
                }
            }
            if (toClose != null) {
                standbyRef.compareAndSet(slot, null);
                log.debug("Flow ASR closing expired unclaimed standby upstream");
                closeUpstreamQuietly(toClose);
            } else if (slot.attachedRelay == null) {
                standbyRef.compareAndSet(slot, null);
            }
        }, STANDBY_TTL_MS, TimeUnit.MILLISECONDS);
    }

    private void sendUpstreamKeepalivePings() {
        for (UpstreamRelay relay : relays.values()) {
            if (relay.closed.get()) continue;
            WebSocket ws = relay.upstream;
            if (ws == null) continue;
            try {
                ws.sendPing(ByteBuffer.wrap(PING_PAYLOAD)).whenComplete((ignored, err) -> {
                    if (err != null && !relay.closed.get() && relay.upstream == ws) {
                        log.warn("Flow ASR upstream keepalive ping failed session={}: {}", relay.sid, err.getMessage());
                        cleanupWithTrace(relay.sid, relay.browserSession, CloseStatus.SERVER_ERROR, "keepalive_error", 1011, err.getMessage());
                    }
                });
            } catch (Exception ex) {
                if (!relay.closed.get() && relay.upstream == ws) {
                    log.warn("Flow ASR upstream keepalive ping threw session={}: {}", relay.sid, ex.getMessage());
                    cleanupWithTrace(relay.sid, relay.browserSession, CloseStatus.SERVER_ERROR, "keepalive_error", 1011, ex.getMessage());
                }
            }
        }
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession browserSession) {
        if (dashscopeApiKey == null || dashscopeApiKey.isBlank()) {
            sendSafe(browserSession, "{\"type\":\"proxy.error\",\"code\":\"NO_KEY\",\"message\":\"未配置 DASHSCOPE_API_KEY\"}");
            closeSafe(browserSession, CloseStatus.POLICY_VIOLATION.withReason("NO_KEY"));
            return;
        }

        String sid = browserSession.getId();
        UpstreamRelay relay = new UpstreamRelay(sid, browserSession);
        relays.put(sid, relay);

        // First attempt to claim a pre-warmed standby upstream connection
        StandbySlot slot = standbyRef.getAndSet(null);
        if (slot != null) {
            boolean claimed = false;
            WebSocket readyUpstream = null;
            Queue<String> buffered = new ConcurrentLinkedQueue<>();
            synchronized (slot.lock) {
                long age = System.currentTimeMillis() - slot.createdAtMs;
                if (!slot.dead && age < STANDBY_ACCEPT_MAX_AGE_MS && !relay.closed.get()) {
                    slot.attachedSid = sid;
                    slot.attachedBrowser = browserSession;
                    slot.attachedRelay = relay;
                    relay.attachedStandbySlot = slot;
                    String msg;
                    while ((msg = slot.earlyMessages.poll()) != null) {
                        buffered.offer(msg);
                    }
                    readyUpstream = slot.upstream;
                    if (readyUpstream != null) {
                        relay.upstream = readyUpstream;
                    }
                    claimed = true;
                }
            }
            if (claimed) {
                long standbyAgeMs = System.currentTimeMillis() - slot.createdAtMs;
                relay.standbyHit = true;
                log.info("Flow ASR WS claimed standby upstream for session={} user={} (age={}ms, buffered={})",
                        sid, relay.userId, standbyAgeMs, buffered.size());
                traceLogger.logBackend("asr", "asr.ws.open", sid, relay.userId,
                        mapOf("standbyHit", true, "standbyAgeMs", standbyAgeMs, "activeRelays", relays.size(), "buffered", buffered.size()));
                String msg;
                while (!relay.closed.get() && browserSession.isOpen() && (msg = buffered.poll()) != null) {
                    inspectIncomingEvent(relay, msg);
                    sendSafe(browserSession, msg);
                }
                if (readyUpstream != null) {
                    relay.drainSendQueue();
                }
                return;
            } else {
                // Expired or dead standby slot: make sure it's closed
                WebSocket staleWs;
                synchronized (slot.lock) {
                    slot.dead = true;
                    staleWs = slot.upstream;
                    slot.upstream = null;
                    slot.earlyMessages.clear();
                }
                closeUpstreamQuietly(staleWs);
            }
        }

        log.info("Flow ASR WS opening upstream for browser session={} user={}",
                sid, relay.userId);
        traceLogger.logBackend("asr", "asr.ws.open", sid, relay.userId,
                mapOf("standbyHit", false, "standbyAgeMs", -1L, "activeRelays", relays.size()));
        connectUpstreamWithRetry(sid, browserSession, relay, 0);
    }

    private void connectUpstreamWithRetry(String sid, WebSocketSession browserSession, UpstreamRelay relay, int attempt) {
        if (relay.closed.get() || !browserSession.isOpen()) return;
        relay.connectAttemptStartMs = System.currentTimeMillis();

        httpClient.newWebSocketBuilder()
                .connectTimeout(Duration.ofSeconds(4))
                .header("Authorization", "Bearer " + dashscopeApiKey.trim())
                .buildAsync(URI.create(dashscopeAsrWsUrl), new WebSocket.Listener() {
                    private final StringBuilder textBuf = new StringBuilder();

                    @Override
                    public void onOpen(WebSocket ws) {
                        if (relay.closed.get()) {
                            closeUpstreamQuietly(ws);
                            return;
                        }
                        relay.upstream = ws;
                        traceLogger.logBackend("asr", "asr.upstream.open", sid, relay.userId,
                                mapOf("connectMs", System.currentTimeMillis() - relay.connectAttemptStartMs,
                                        "attempt", attempt, "standbyHit", false));
                        relay.drainSendQueue();
                        ws.request(1);
                    }

                    @Override
                    public CompletionStage<?> onText(WebSocket ws, CharSequence data, boolean last) {
                        textBuf.append(data);
                        if (last) {
                            String full = textBuf.toString();
                            textBuf.setLength(0);
                            inspectIncomingEvent(relay, full);
                            if (!relay.closed.get() && browserSession.isOpen()) {
                                sendSafe(browserSession, full);
                            }
                        }
                        ws.request(1);
                        return null;
                    }

                    @Override
                    public CompletionStage<?> onClose(WebSocket ws, int statusCode, String reason) {
                        if (relay.closed.get() || relay.upstream != ws) {
                            log.debug("Flow ASR ignoring stale upstream close session={} code={}", sid, statusCode);
                            return null;
                        }
                        log.info("Flow ASR upstream closed session={} code={} reason={}", sid, statusCode, reason);
                        cleanupWithTrace(sid, browserSession, CloseStatus.NORMAL, "upstream", statusCode, reason);
                        return null;
                    }

                    @Override
                    public void onError(WebSocket ws, Throwable error) {
                        if (relay.closed.get() || relay.upstream != ws) {
                            log.debug("Flow ASR ignoring stale upstream error session={}: {}", sid, error.getMessage());
                            return;
                        }
                        log.warn("Flow ASR upstream error session={}: {}", sid, error.getMessage());
                        traceLogger.logBackend("asr", "asr.upstream.error", sid, relay.userId,
                                mapOf("attempt", attempt, "elapsedMs", System.currentTimeMillis() - relay.connectAttemptStartMs, "error", error.getMessage()));
                        sendSafe(browserSession, "{\"type\":\"proxy.error\",\"code\":\"UPSTREAM_ERROR\",\"message\":\""
                                + escapeJson(error.getMessage()) + "\"}");
                        cleanupWithTrace(sid, browserSession, CloseStatus.SERVER_ERROR, "upstream_error", 1011, error.getMessage());
                    }
                })
                .whenComplete((ws, err) -> {
                    if (err != null) {
                        if (relay.closed.get() || !browserSession.isOpen()) return;
                        long elapsed = System.currentTimeMillis() - relay.connectAttemptStartMs;
                        traceLogger.logBackend("asr", "asr.upstream.error", sid, relay.userId,
                                mapOf("attempt", attempt, "elapsedMs", elapsed, "error", err.getMessage()));
                        if (attempt < MAX_CONNECT_RETRIES) {
                            log.warn("Flow ASR upstream handshake failed session={} attempt={}, retrying in {}ms: {}",
                                    sid, attempt, RETRY_BACKOFF_MS, err.getMessage());
                            try {
                                heartbeatExec.schedule(
                                        () -> connectUpstreamWithRetry(sid, browserSession, relay, attempt + 1),
                                        RETRY_BACKOFF_MS,
                                        TimeUnit.MILLISECONDS
                                );
                            } catch (Exception schedEx) {
                                sendSafe(browserSession, "{\"type\":\"proxy.error\",\"code\":\"CONNECT_FAILED\",\"message\":\""
                                        + escapeJson(err.getMessage()) + "\"}");
                                cleanupWithTrace(sid, browserSession, CloseStatus.SERVER_ERROR, "handshake_failed", 1011, err.getMessage());
                            }
                            return;
                        }
                        log.warn("Flow ASR upstream handshake failed session={} (exhausted): {}", sid, err.getMessage());
                        sendSafe(browserSession, "{\"type\":\"proxy.error\",\"code\":\"CONNECT_FAILED\",\"message\":\""
                                + escapeJson(err.getMessage()) + "\"}");
                        cleanupWithTrace(sid, browserSession, CloseStatus.SERVER_ERROR, "handshake_failed", 1011, err.getMessage());
                    }
                });
    }

    @Override
    protected void handleTextMessage(WebSocketSession browserSession, TextMessage message) {
        String payload = message.getPayload();
        // Lightweight browser <-> proxy heartbeat (do not forward to DashScope)
        if (payload.contains("\"proxy.ping\"")) {
            sendSafe(browserSession, "{\"type\":\"proxy.pong\"}");
            return;
        }
        UpstreamRelay relay = relays.get(browserSession.getId());
        if (relay == null || relay.closed.get()) return;
        boolean wasPreAudio = !relay.hasSentAudio;
        boolean isAudio = isAudioPayload(payload);
        inspectOutgoingMessage(relay, payload);
        relay.enqueue(payload, wasPreAudio, isAudio);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession browserSession, CloseStatus status) {
        cleanupWithTrace(
                browserSession.getId(),
                browserSession,
                status,
                "browser",
                status != null ? status.getCode() : -1,
                status != null ? status.getReason() : ""
        );
    }

    @Override
    public void handleTransportError(WebSocketSession browserSession, Throwable exception) {
        log.debug("Flow ASR browser transport error session={}: {}", browserSession.getId(), exception.getMessage());
        cleanupWithTrace(
                browserSession.getId(),
                browserSession,
                CloseStatus.SERVER_ERROR,
                "browser_transport_error",
                1011,
                exception.getMessage()
        );
    }

    private void cleanupWithTrace(String sid, WebSocketSession browserSession, CloseStatus closeStatus,
                                  String who, int code, String reason) {
        UpstreamRelay relay = relays.get(sid);
        if (relay != null && !relay.closed.get()) {
            traceLogger.logBackend("asr", "asr.ws.close", sid, relay.userId,
                    mapOf("who", who, "code", code, "reason", reason == null ? "" : reason,
                            "lifeMs", System.currentTimeMillis() - relay.openedAtMs));
        }
        cleanup(sid, browserSession, closeStatus);
    }

    boolean shouldRebuildStandbyOnClose(UpstreamRelay relay, int statusCode) {
        if (relay == null || statusCode != DASHSCOPE_BATCHING_CLOSE_CODE) return false;
        if (!relay.standbyHit || relay.hasSentAudio || relay.closed.get()) return false;
        if (relay.browserSession == null || !relay.browserSession.isOpen()) return false;
        return relay.standbyRebuilt.compareAndSet(false, true);
    }

    private static boolean isAudioPayload(String payload) {
        return payload != null && (payload.contains("\"input_audio_buffer.append\"")
                || payload.contains("\"input_audio_buffer.commit\""));
    }

    private boolean trySilentStandbyRebuildOnSendFailure(UpstreamRelay relay, WebSocket failedWs, QueuedPayload unsentItem, String errMsg) {
        if (relay == null || !relay.standbyHit || relay.closed.get()) return false;
        boolean preAudio = (unsentItem != null && unsentItem.wasPreAudio) || !relay.hasSentAudio;
        if (!preAudio || relay.hasDeliveredAudio) return false;
        if (relay.browserSession == null || !relay.browserSession.isOpen()) return false;
        if (!relay.standbyRebuilt.compareAndSet(false, true)) return false;
        if (unsentItem != null && unsentItem.payload != null
                && !unsentItem.payload.equals(relay.lastSessionUpdatePayload)) {
            relay.sendQueue.offerFirst(unsentItem);
        }
        log.warn("Flow ASR standby sendText failed pre-audio session={}, silently rebuilding fresh upstream: {}",
                relay.sid, errMsg);
        rebuildFreshUpstreamForRelay(relay.sid, relay.browserSession, relay, failedWs, DASHSCOPE_BATCHING_CLOSE_CODE, errMsg);
        return true;
    }

    private void rebuildFreshUpstreamForRelay(
            String sid,
            WebSocketSession browserSession,
            UpstreamRelay relay,
            WebSocket deadWs,
            int statusCode,
            String reason
    ) {
        detachAndKillStandbySlot(relay, deadWs);
        if (relay.upstream == deadWs) {
            relay.upstream = null;
        }
        closeUpstreamQuietly(deadWs);
        String sessionUpdate = relay.lastSessionUpdatePayload;
        boolean replayingSessionUpdate = false;
        QueuedPayload head = relay.sendQueue.peekFirst();
        if (sessionUpdate != null && (head == null || !sessionUpdate.equals(head.payload))) {
            relay.sendQueue.offerFirst(new QueuedPayload(sessionUpdate, true, false));
            replayingSessionUpdate = true;
        }
        traceLogger.logBackend("asr", "asr.standby.rebuild", sid, relay.userId,
                mapOf("code", statusCode, "reason", reason == null ? "" : reason,
                        "replayingSessionUpdate", replayingSessionUpdate));
        connectUpstreamWithRetry(sid, browserSession, relay, 0);
    }

    private void detachAndKillStandbySlot(UpstreamRelay relay, WebSocket alreadyClosingWs) {
        if (relay == null) return;
        StandbySlot slot = relay.attachedStandbySlot;
        relay.attachedStandbySlot = null;
        if (slot == null) return;
        WebSocket slotWs;
        synchronized (slot.lock) {
            slot.dead = true;
            slotWs = slot.upstream;
            slot.upstream = null;
            slot.attachedRelay = null;
            slot.attachedBrowser = null;
            slot.attachedSid = null;
            slot.earlyMessages.clear();
        }
        standbyRef.compareAndSet(slot, null);
        if (slotWs != null && slotWs != alreadyClosingWs) {
            closeUpstreamQuietly(slotWs);
        }
    }

    void inspectOutgoingMessage(UpstreamRelay relay, String payload) {
        // Fast-path: NEVER parse audio append frames
        if (payload.contains("\"input_audio_buffer.append\"")) {
            relay.hasSentAudio = true;
            long now = System.currentTimeMillis();
            if (relay.turnStartMs == 0L) relay.turnStartMs = now;
            relay.turnChunkCount++;
            return;
        }
        if (payload.contains("\"input_audio_buffer.commit\"")) {
            relay.hasSentAudio = true;
            relay.turnCommitAtMs = System.currentTimeMillis();
            return;
        }
        if (payload.contains("\"session.update\"")) {
            relay.lastSessionUpdatePayload = payload;
            try {
                JsonNode root = objectMapper.readTree(payload);
                JsonNode sess = root.path("session");
                JsonNode corpusText = sess.path("input_audio_transcription").path("corpus").path("text");
                String cText = corpusText.isTextual() ? corpusText.asText("") : "";
                relay.hasCorpus = !cText.isBlank();
                relay.corpusLen = cText.length();
                JsonNode td = sess.path("turn_detection");
                relay.turnDetection = td.isMissingNode() || td.isNull() ? "null" : td.path("type").asText("custom");
            } catch (Exception ignored) {
            }
        }
    }

    private void inspectIncomingEvent(UpstreamRelay relay, String full) {
        if (full == null || full.isEmpty()) return;
        if (full.contains("\"conversation.item.input_audio_transcription.text\"")) {
            long now = System.currentTimeMillis();
            if (relay.turnFirstInterimAtMs == 0L) relay.turnFirstInterimAtMs = now;
            relay.turnInterimCount++;
            try {
                JsonNode ev = objectMapper.readTree(full);
                relay.turnLastInterim = (ev.path("text").asText("") + ev.path("stash").asText("")).trim();
            } catch (Exception ignored) {
            }
            return;
        }
        if (full.contains("\"conversation.item.input_audio_transcription.completed\"")) {
            long now = System.currentTimeMillis();
            String transcript = "";
            try {
                JsonNode ev = objectMapper.readTree(full);
                transcript = ev.path("transcript").asText("");
            } catch (Exception ignored) {
            }
            long turnDurMs = relay.turnStartMs > 0L ? (now - relay.turnStartMs) : -1L;
            long firstInterimLagMs = (relay.turnStartMs > 0L && relay.turnFirstInterimAtMs > 0L)
                    ? (relay.turnFirstInterimAtMs - relay.turnStartMs) : -1L;
            long commitToFinalMs = relay.turnCommitAtMs > 0L ? (now - relay.turnCommitAtMs) : -1L;
            traceLogger.logBackend("asr", "asr.turn.done", relay.sid, relay.userId,
                    mapOf("chunks", relay.turnChunkCount,
                            "turnDurMs", turnDurMs,
                            "firstInterimLagMs", firstInterimLagMs,
                            "interimCount", relay.turnInterimCount,
                            "commitToFinalMs", commitToFinalMs,
                            "transcript", transcript));
            relay.resetTurnStats();
            return;
        }
        if (full.contains("\"session.updated\"")) {
            long now = System.currentTimeMillis();
            relay.handshakeReadyAtMs = now;
            traceLogger.logBackend("asr", "asr.session.updated", relay.sid, relay.userId,
                    mapOf("handshakeTotalMs", now - relay.openedAtMs,
                            "standbyHit", relay.standbyHit,
                            "hasCorpus", relay.hasCorpus,
                            "corpusLen", relay.corpusLen,
                            "turnDetection", relay.turnDetection));
            return;
        }
        if (full.contains("\"type\":\"error\"") || full.contains("\"type\": \"error\"")) {
            try {
                JsonNode ev = objectMapper.readTree(full);
                String msg = ev.path("error").path("message").asText(ev.toString());
                traceLogger.logBackend("asr", "asr.upstream.asr_error", relay.sid, relay.userId,
                        mapOf("error", msg));
            } catch (Exception ignored) {
            }
        }
    }

    private static Map<String, Object> mapOf(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i + 1 < kv.length; i += 2) {
            m.put(String.valueOf(kv[i]), kv[i + 1]);
        }
        return m;
    }

    private void cleanup(String sid, WebSocketSession browserSession, CloseStatus closeStatus) {
        UpstreamRelay relay = relays.remove(sid);
        if (relay != null && relay.closed.compareAndSet(false, true)) {
            relay.sendQueue.clear();
            WebSocket upstream = relay.upstream;
            relay.upstream = null;
            detachAndKillStandbySlot(relay, upstream);
            closeUpstreamQuietly(upstream);
        }
        closeSafe(browserSession, closeStatus);
    }

    private static void closeUpstreamQuietly(WebSocket upstream) {
        if (upstream == null) return;
        try {
            upstream.sendClose(WebSocket.NORMAL_CLOSURE, "bye")
                    .orTimeout(2, TimeUnit.SECONDS)
                    .whenComplete((ignored, err) -> {
                        if (err != null) {
                            try {
                                upstream.abort();
                            } catch (Exception ignoredAbort) {
                            }
                        }
                    });
        } catch (Exception ignored) {
            try {
                upstream.abort();
            } catch (Exception ignoredAbort) {
            }
        }
    }

    private void sendSafe(WebSocketSession session, String text) {
        if (session == null || !session.isOpen()) return;
        synchronized (session) {
            try {
                if (session.isOpen()) {
                    session.sendMessage(new TextMessage(text));
                }
            } catch (IOException | IllegalStateException e) {
                log.debug("Flow ASR failed to send to browser: {}", e.getMessage());
            }
        }
    }

    private void closeSafe(WebSocketSession session, CloseStatus status) {
        if (session == null || !session.isOpen()) return;
        synchronized (session) {
            try {
                if (session.isOpen()) {
                    session.close(status != null ? status : CloseStatus.NORMAL);
                }
            } catch (IOException | IllegalStateException ignored) {
            }
        }
    }

    private static String escapeJson(String s) {
        if (s == null) return "error";
        return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", " ").replace("\r", " ");
    }
}
