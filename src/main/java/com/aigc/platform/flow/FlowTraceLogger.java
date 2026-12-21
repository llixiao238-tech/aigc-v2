package com.aigc.platform.flow;

import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.BufferedWriter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Flow 语音画布端到端结构化测试日志记录器（纯本地 NDJSON 文件，零 SQLite 写入）。
 * 绝不记录原始 API Key 或音频 base64。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class FlowTraceLogger {

    public static final String TRACE_FILE_DISPLAY = "logs/flow-test-trace.jsonl";
    private static final Path TRACE_FILE = Path.of("logs", "flow-test-trace.jsonl");
    private static final Path PREV_TRACE_FILE = Path.of("logs", "flow-test-trace.prev.jsonl");
    private static final long MAX_FILE_BYTES = 20L * 1024L * 1024L;
    private static final int MAX_BATCH_SIZE = 80;
    private static final int MAX_STRING_LEN = 400;
    private static final int MAX_DEPTH = 4;
    private static final DateTimeFormatter TS_FMT = DateTimeFormatter.ISO_OFFSET_DATE_TIME;
    private static final ZoneId LOCAL_ZONE = ZoneId.systemDefault();

    private final ObjectMapper objectMapper;
    private final Object writeLock = new Object();

    public void logBackend(String cat, String ev, String sid, Object userId, Map<String, Object> data) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("ts", nowIso());
        row.put("side", "be");
        row.put("cat", safeStr(cat));
        row.put("ev", safeStr(ev));
        if (sid != null && !sid.isBlank()) {
            row.put("sid", safeStr(sid));
        }
        if (userId != null) {
            row.put("uid", userId);
        }
        if (data != null && !data.isEmpty()) {
            row.put("data", sanitizeValue(data, 0));
        }
        appendLine(row);
    }

    public int logFrontendBatch(String sid, Long userId, List<Map<String, Object>> events) {
        if (events == null || events.isEmpty()) {
            return 0;
        }
        int limit = Math.min(events.size(), MAX_BATCH_SIZE);
        List<String> lines = new ArrayList<>(limit);
        String serverTs = nowIso();
        String cleanSid = (sid != null && !sid.isBlank()) ? safeStr(sid) : null;

        for (int i = 0; i < limit; i++) {
            Map<String, Object> item = events.get(i);
            if (item == null) continue;
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("ts", serverTs);
            row.put("side", "fe");
            if (cleanSid != null) row.put("sid", cleanSid);
            if (userId != null) row.put("uid", userId);
            if (item.containsKey("cat")) row.put("cat", safeStr(String.valueOf(item.get("cat"))));
            if (item.containsKey("ev")) row.put("ev", safeStr(String.valueOf(item.get("ev"))));
            if (item.containsKey("clientTs")) row.put("clientTs", sanitizeValue(item.get("clientTs"), 0));
            if (item.containsKey("monoMs")) row.put("monoMs", sanitizeValue(item.get("monoMs"), 0));
            if (item.get("data") != null) row.put("data", sanitizeValue(item.get("data"), 0));
            try {
                lines.add(objectMapper.writeValueAsString(row));
            } catch (Exception e) {
                log.debug("FlowTraceLogger serialize fe event failed: {}", e.getMessage());
            }
        }
        if (lines.isEmpty()) return 0;
        writeLines(lines);
        return lines.size();
    }

    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> readRecent(int limit) {
        int clamped = Math.min(Math.max(limit, 1), 300);
        Deque<String> tail = new ArrayDeque<>(clamped);
        synchronized (writeLock) {
            if (!Files.exists(TRACE_FILE)) {
                return List.of();
            }
            try (var reader = Files.newBufferedReader(TRACE_FILE, StandardCharsets.UTF_8)) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (line.isBlank()) continue;
                    if (tail.size() >= clamped) {
                        tail.removeFirst();
                    }
                    tail.addLast(line);
                }
            } catch (IOException e) {
                log.debug("FlowTraceLogger readRecent failed: {}", e.getMessage());
                return List.of();
            }
        }
        List<Map<String, Object>> out = new ArrayList<>(tail.size());
        for (String line : tail) {
            try {
                out.add(objectMapper.readValue(line, Map.class));
            } catch (Exception ignored) {
                // skip malformed line
            }
        }
        return out;
    }

    private void appendLine(Map<String, Object> row) {
        try {
            String json = objectMapper.writeValueAsString(row);
            writeLines(List.of(json));
        } catch (Exception e) {
            log.debug("FlowTraceLogger serialize be event failed: {}", e.getMessage());
        }
    }

    private void writeLines(List<String> lines) {
        synchronized (writeLock) {
            try {
                Path parent = TRACE_FILE.getParent();
                if (parent != null && !Files.exists(parent)) {
                    Files.createDirectories(parent);
                }
                if (Files.exists(TRACE_FILE) && Files.size(TRACE_FILE) >= MAX_FILE_BYTES) {
                    Files.move(TRACE_FILE, PREV_TRACE_FILE,
                            StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
                }
            } catch (IOException rotateEx) {
                try {
                    if (Files.exists(TRACE_FILE) && Files.size(TRACE_FILE) >= MAX_FILE_BYTES) {
                        Files.move(TRACE_FILE, PREV_TRACE_FILE, StandardCopyOption.REPLACE_EXISTING);
                    }
                } catch (IOException ignored) {
                }
            }
            try (BufferedWriter w = Files.newBufferedWriter(
                    TRACE_FILE,
                    StandardCharsets.UTF_8,
                    StandardOpenOption.CREATE,
                    StandardOpenOption.APPEND
            )) {
                for (String line : lines) {
                    w.write(line);
                    w.newLine();
                }
            } catch (IOException e) {
                log.debug("FlowTraceLogger write failed: {}", e.getMessage());
            }
        }
    }

    private static String nowIso() {
        return OffsetDateTime.now(LOCAL_ZONE).format(TS_FMT);
    }

    private static String safeStr(String s) {
        if (s == null) return "";
        if (s.length() > MAX_STRING_LEN) {
            return s.substring(0, MAX_STRING_LEN) + "…";
        }
        return s;
    }

    private static Object sanitizeValue(Object val, int depth) {
        if (val == null || val instanceof Number || val instanceof Boolean) {
            return val;
        }
        if (val instanceof String s) {
            return safeStr(s);
        }
        if (depth >= MAX_DEPTH) {
            return safeStr(String.valueOf(val));
        }
        if (val instanceof Map<?, ?> map) {
            Map<String, Object> out = new LinkedHashMap<>();
            int count = 0;
            for (Map.Entry<?, ?> e : map.entrySet()) {
                if (count++ >= 40) break;
                String k = String.valueOf(e.getKey());
                if ("audio".equalsIgnoreCase(k) || "apiKey".equalsIgnoreCase(k)
                        || "api_key".equalsIgnoreCase(k) || "authorization".equalsIgnoreCase(k)) {
                    out.put(k, "[redacted]");
                } else {
                    out.put(k, sanitizeValue(e.getValue(), depth + 1));
                }
            }
            return out;
        }
        if (val instanceof List<?> list) {
            int max = Math.min(list.size(), 25);
            List<Object> out = new ArrayList<>(max);
            for (int i = 0; i < max; i++) {
                out.add(sanitizeValue(list.get(i), depth + 1));
            }
            return out;
        }
        return safeStr(String.valueOf(val));
    }
}
