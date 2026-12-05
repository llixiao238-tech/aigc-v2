package com.aigc.platform.shared.task;

import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import com.aigc.platform.workshop.Asset;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * 数据库迁移：当 JobType 枚举新增值时，同步更新 generation_job 表的 CHECK 约束。
 * Hibernate ddl-auto=update 不会自动更新 CHECK 约束中的枚举值列表。
 */
@Slf4j
@Component
public class DatabaseMigration {

    private final JdbcTemplate jdbcTemplate;

    public DatabaseMigration(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    /**
     * 补齐并发路径上的查询索引。
     *
     * 没有这些索引时，每 2 秒的 PENDING 扫描、班级看板按 user_id 聚合、
     * 输出按 shot_id 查询、记账按 job_id 归集全是全表扫。并发一上来，
     * 读放大就会和写事务抢同一份 IO。
     *
     * 全部使用 IF NOT EXISTS，重复启动安全。
     */
    @EventListener(ApplicationReadyEvent.class)
    public void ensurePerformanceIndexes() {
        String[][] indexes = {
                {"idx_job_status_created", "CREATE INDEX IF NOT EXISTS idx_job_status_created ON generation_job(status, created_at)"},
                {"idx_job_user_status", "CREATE INDEX IF NOT EXISTS idx_job_user_status ON generation_job(user_id, status)"},
                {"idx_job_target", "CREATE INDEX IF NOT EXISTS idx_job_target ON generation_job(target_type, target_id, status)"},
                {"idx_output_shot", "CREATE INDEX IF NOT EXISTS idx_output_shot ON output(shot_id)"},
                {"idx_token_record_job", "CREATE INDEX IF NOT EXISTS idx_token_record_job ON token_record(job_id, scene)"}
        };
        for (String[] item : indexes) {
            try {
                jdbcTemplate.execute(item[1]);
            } catch (Exception e) {
                log.warn("[Index] {} 创建失败（可能表不存在）：{}", item[0], e.getMessage());
            }
        }
        log.info("[Index] 性能索引检查完成（{} 条）", indexes.length);
    }

    @EventListener(ApplicationReadyEvent.class)
    public void migrateGenerationJobCheckConstraint() {
        try {
            // 获取当前约束中允许的枚举值
            String createSql = jdbcTemplate.queryForObject(
                    "SELECT sql FROM sqlite_master WHERE type='table' AND name='generation_job'",
                    String.class
            );

            if (createSql == null) {
                log.warn("[Migration] generation_job table not found, skipping");
                return;
            }

            // 大小写不敏感地查找 CHECK 约束（支持列级和表级两种格式）
            Pattern pattern = Pattern.compile("check\\s*\\(\\s*type\\s+in\\s*\\(([^)]+)\\)\\s*\\)", Pattern.CASE_INSENSITIVE);
            Matcher matcher = pattern.matcher(createSql);
            if (!matcher.find()) {
                log.info("[Migration] No CHECK constraint on generation_job.type found, skipping");
                return;
            }

            String valuesStr = matcher.group(1);
            String matchedClause = matcher.group(0);

            // 解析已有值
            Set<String> existingValues = Arrays.stream(valuesStr.split(","))
                    .map(s -> s.trim().replace("'", ""))
                    .collect(Collectors.toSet());

            // 获取 Java 枚举中所有值
            Set<String> enumValues = Arrays.stream(JobType.values())
                    .map(Enum::name)
                    .collect(Collectors.toSet());

            // 检查是否缺失
            Set<String> missing = enumValues.stream()
                    .filter(v -> !existingValues.contains(v))
                    .collect(Collectors.toSet());

            if (missing.isEmpty()) {
                log.info("[Migration] CHECK constraint is up to date");
                return;
            }

            log.info("[Migration] Missing enum values in CHECK constraint: {}, migrating...", missing);

            // 重建表以更新 CHECK 约束
            Set<String> allValues = new HashSet<>(existingValues);
            allValues.addAll(missing);
            String newValuesList = allValues.stream()
                    .sorted()
                    .map(v -> "'" + v + "'")
                    .collect(Collectors.joining(","));

            String newCheckClause = "check (type in (" + newValuesList + "))";
            String newCreateSql = createSql.replace(matchedClause, newCheckClause);

            // SQLite 无法直接修改 CHECK 约束，需要重建表
            jdbcTemplate.execute("PRAGMA foreign_keys=OFF");
            jdbcTemplate.execute("BEGIN TRANSACTION");

            // 创建新表
            jdbcTemplate.execute("DROP TABLE IF EXISTS generation_job_new");
            jdbcTemplate.execute(newCreateSql.replace("generation_job", "generation_job_new"));

            // 复制数据
            List<String> columns = jdbcTemplate.queryForList(
                    "SELECT name FROM pragma_table_info('generation_job') WHERE name != ''",
                    String.class
            );
            String colStr = String.join(", ", columns);
            jdbcTemplate.execute("INSERT INTO generation_job_new (" + colStr + ") SELECT " + colStr + " FROM generation_job");

            // 交换表
            jdbcTemplate.execute("DROP TABLE generation_job");
            jdbcTemplate.execute("ALTER TABLE generation_job_new RENAME TO generation_job");

            jdbcTemplate.execute("COMMIT");
            jdbcTemplate.execute("PRAGMA foreign_keys=ON");

            log.info("[Migration] CHECK constraint updated successfully. Added: {}", missing);
        } catch (Exception e) {
            log.error("[Migration] Failed to update CHECK constraint", e);
        }
    }

    /**
     * asset.category 的 CHECK 约束需随枚举扩展（AUDIO / VIDEO / SUBTITLE 为后增类型）。
     * 幂等：约束中已包含 AUDIO 即跳过。
     */
    @EventListener(ApplicationReadyEvent.class)
    public void migrateAssetCategoryConstraint() {
        try {
            String createSql = jdbcTemplate.queryForObject(
                    "SELECT sql FROM sqlite_master WHERE type='table' AND name='asset'",
                    String.class
            );
            if (createSql == null) {
                return;
            }
            Pattern pattern = Pattern.compile("check\\s*\\(\\s*category\\s+in\\s*\\(([^)]+)\\)\\s*\\)", Pattern.CASE_INSENSITIVE);
            Matcher matcher = pattern.matcher(createSql);
            if (!matcher.find()) {
                return;
            }
            String valuesStr = matcher.group(1);
            String matchedClause = matcher.group(0);

            Set<String> existingValues = Arrays.stream(valuesStr.split(","))
                    .map(s -> s.trim().replace("'", ""))
                    .collect(Collectors.toSet());
            Set<String> enumValues = Arrays.stream(Asset.Category.values())
                    .map(Enum::name)
                    .collect(Collectors.toSet());
            Set<String> missing = enumValues.stream()
                    .filter(v -> !existingValues.contains(v))
                    .collect(Collectors.toSet());
            if (missing.isEmpty()) {
                return;
            }

            log.info("[Migration] Missing asset categories in CHECK constraint: {}, migrating...", missing);

            Set<String> allValues = new HashSet<>(existingValues);
            allValues.addAll(missing);
            String newValuesList = allValues.stream()
                    .sorted()
                    .map(v -> "'" + v + "'")
                    .collect(Collectors.joining(","));
            String newCreateSql = createSql.replace(matchedClause, "check (category in (" + newValuesList + "))");

            jdbcTemplate.execute("PRAGMA foreign_keys=OFF");
            jdbcTemplate.execute("BEGIN TRANSACTION");
            jdbcTemplate.execute("DROP TABLE IF EXISTS asset_new");
            jdbcTemplate.execute(newCreateSql.replaceFirst("(?i)(create\\s+table\\s+)asset\\b", "$1asset_new"));

            List<String> columns = jdbcTemplate.queryForList(
                    "SELECT name FROM pragma_table_info('asset') WHERE name != ''",
                    String.class
            );
            String colStr = String.join(", ", columns);
            jdbcTemplate.execute("INSERT INTO asset_new (" + colStr + ") SELECT " + colStr + " FROM asset");
            jdbcTemplate.execute("DROP TABLE asset");
            jdbcTemplate.execute("ALTER TABLE asset_new RENAME TO asset");
            jdbcTemplate.execute("COMMIT");
            jdbcTemplate.execute("PRAGMA foreign_keys=ON");

            log.info("[Migration] Asset category CHECK constraint updated. Added: {}", missing);
        } catch (Exception e) {
            log.error("[Migration] Failed to update asset CHECK constraint", e);
        }
    }
}
