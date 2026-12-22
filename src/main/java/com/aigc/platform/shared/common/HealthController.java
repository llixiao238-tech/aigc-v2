package com.aigc.platform.shared.common;

import com.aigc.platform.shared.task.TaskRunner;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 健康检查端点（免鉴权），供蓝绿热切换与监控探测实例及 SQLite 就绪状态。
 */
@RestController
@RequestMapping("/api")
public class HealthController {

    private final JdbcTemplate jdbcTemplate;
    private final TaskRunner taskRunner;
    private final String startedAt = Instant.now().toString();

    @Value("${server.port:8080}")
    private int port;

    @Value("${app.deploy.slot:single}")
    private String slot;

    @Value("${app.deploy.version:dev}")
    private String version;

    public HealthController(JdbcTemplate jdbcTemplate, TaskRunner taskRunner) {
        this.jdbcTemplate = jdbcTemplate;
        this.taskRunner = taskRunner;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("service", "aigc-platform");
        body.put("slot", slot);
        body.put("port", port);
        body.put("version", version);
        body.put("inFlightJobs", taskRunner.getInFlight());
        body.put("startedAt", startedAt);
        body.put("timestamp", LocalDateTime.now().toString());
        try {
            Integer ping = jdbcTemplate.queryForObject("SELECT 1", Integer.class);
            if (ping != null && ping == 1) {
                body.put("status", "UP");
                return ResponseEntity.ok(body);
            }
            body.put("status", "DOWN");
            body.put("error", "Unexpected DB ping result");
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(body);
        } catch (Exception e) {
            body.put("status", "DOWN");
            body.put("error", e.getMessage());
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(body);
        }
    }
}
