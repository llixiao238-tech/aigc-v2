package com.aigc.platform.shared;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 启动时数据库 Schema 迁移入口。
 * SQLite 不支持修改既有 CHECK 约束等 DDL，历史遗留结构问题在此统一修复。
 */
@Component
@Order(1)
public class DatabaseMigrationRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DatabaseMigrationRunner.class);
    private static final DateTimeFormatter SQLITE_TS_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss.SSS");
    private static final ObjectMapper JSON_MAPPER = new ObjectMapper();

    private final DataSource dataSource;

    public DatabaseMigrationRunner(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    @Override
    public void run(ApplicationArguments args) {
        dropTableIfExists("user_api_key");
        ensureColumnExists("shot", "frame_prompt", "TEXT");
        ensureColumnExists("shot_asset_snapshot", "media_type", "VARCHAR(50)");
        ensureShotProfessionalColumns();
        ensureSettingCollectionColumns();
        ensureProjectHomeColumns();
        enforceOneStudentOneClass();
        repairNullTimestamps("class_group");
        repairNullTimestamps("class_student");
        repairNullTimestamps("temp_token");
        normalizeTimestampFormat();
        migrateUserRoleConstraint();
        migrateTransferRecordTypeConstraint();
        migrateLessonToCourse();
        migrateUserModelConfigToCustom();
        stripSeedanceBrandPrefix();
        ensureFlowCanvasColumns();
        ensurePersonalizationAndLibraryColumns();
        ensureProjectFolderColumns();
        migrateLegacyWorkshopSkillsToLibrary();
    }

    /** 展示名统一：去掉 Seedance 模型前的 Doubao 前缀（含历史自定义模型） */
    private void stripSeedanceBrandPrefix() {
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            int n = s.executeUpdate(
                    "UPDATE user_custom_model SET name = REPLACE(name, 'Doubao Seedance', 'Seedance') "
                            + "WHERE name LIKE 'Doubao Seedance%'");
            if (n > 0) log.info("Renamed {} custom model name(s): Doubao Seedance -> Seedance", n);
        } catch (Exception e) {
            log.debug("Skip Seedance prefix migration: {}", e.getMessage());
        }
    }

    /* ============ 旧模型接入配置 → 自定义模型 ============ */

    /**
     * 旧 user_model_config（勾选预置模型 + 共用 Key/接口地址）升级为 user_custom_model（逐模型自定义配置）：
     * 旧配置勾选的模型逐一展开，按 所属适配器 → 协议 映射（ark-image→openai-images、
     * ark-video→ark-tasks、hunyuan→hunyuan-tasks），Key 密文 / 末 4 位 / 接口地址直接复制（Base URL 模式）。
     * minimax-h3（云端工作流无 Key）与文本模型跳过。
     * 幂等：目标表已存在同 (user_id, model_id) 记录则跳过该条；旧表不存在直接返回。
     */
    private void migrateUserModelConfigToCustom() {
        // 旧模型 ID → {协议, 模态, 展示名, 标注}
        String[][] mapping = {
                {"doubao-seedream-5-0-260128", "openai-images", "IMAGE", "Doubao Seedream 5.0", "文生图 · 参考图"},
                {"doubao-seedream-5-0-pro-260628", "openai-images", "IMAGE", "Doubao Seedream 5.0 Pro", "精细绘制 · 局部重绘"},
                {"doubao-seedance-2-0-260128", "ark-tasks", "VIDEO", "Seedance 2.0", "720P-2K · 高质量"},
                {"doubao-seedance-2-0-fast-260128", "ark-tasks", "VIDEO", "Seedance 2.0 Fast", "720P-2K · 极速"},
                {"doubao-seedance-2-0-mini-260615", "ark-tasks", "VIDEO", "Seedance 2.0 Mini", "720P-2K · 轻量"},
                {"hy-3d-3.0", "hunyuan-tasks", "THREED", "混元3D 3.0", "图生3D / 文生3D"},
                {"hy-3d-3.1", "hunyuan-tasks", "THREED", "混元3D 3.1", "图生3D / 文生3D · 高精度"},
        };
        java.util.Map<String, String[]> byModelId = new java.util.HashMap<>();
        for (String[] row : mapping) {
            byModelId.put(row[0], row);
        }

        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            boolean hasOld;
            try (ResultSet rs = s.executeQuery(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name='user_model_config'")) {
                hasOld = rs.next();
            }
            if (!hasOld) {
                return; // 旧表不存在（全新库或已清理）
            }
            boolean hasNew;
            try (ResultSet rs = s.executeQuery(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name='user_custom_model'")) {
                hasNew = rs.next();
            }
            if (!hasNew) {
                return; // 新表尚未创建（应由 Hibernate 按实体建表，下次启动再迁移）
            }

            // 已存在的 (user_id, model_id) 集合，保证幂等
            java.util.Set<String> existing = new java.util.HashSet<>();
            try (ResultSet rs = s.executeQuery("SELECT user_id, model_id FROM user_custom_model")) {
                while (rs.next()) {
                    existing.add(rs.getLong(1) + "|" + rs.getString(2));
                }
            }

            String now = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss.SSS"));
            String selectSql = "SELECT user_id, key_ciphertext, key_last4, base_url, models FROM user_model_config";
            String insertSql = "INSERT INTO user_custom_model " +
                    "(user_id, model_id, display_name, modality, protocol, base_url, full_url, spec, " +
                    "key_ciphertext, key_last4, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)";

            // 先读出全部旧配置（避免写入时游标失效）
            java.util.List<Object[]> oldConfigs = new java.util.ArrayList<>();
            try (ResultSet rs = s.executeQuery(selectSql)) {
                while (rs.next()) {
                    oldConfigs.add(new Object[]{
                            rs.getLong("user_id"), rs.getString("key_ciphertext"), rs.getString("key_last4"),
                            rs.getString("base_url"), rs.getString("models")});
                }
            }

            c.setAutoCommit(false);
            try (java.sql.PreparedStatement insert = c.prepareStatement(insertSql)) {
                for (Object[] row : oldConfigs) {
                    long userId = (Long) row[0];
                    String keyCiphertext = (String) row[1];
                    String keyLast4 = (String) row[2];
                    String baseUrl = (String) row[3];
                    String modelsJson = (String) row[4];
                    for (String modelId : parseJsonArray(modelsJson)) {
                        String[] info = byModelId.get(modelId);
                        if (info == null) {
                            continue; // minimax-h3 / 文本等不迁移
                        }
                        if (existing.contains(userId + "|" + modelId)) {
                            continue;
                        }
                        insert.setLong(1, userId);
                        insert.setString(2, modelId);
                        insert.setString(3, info[3]);
                        insert.setString(4, info[2]);
                        insert.setString(5, info[1]);
                        insert.setString(6, baseUrl);
                        insert.setInt(7, 0);
                        insert.setString(8, info[4]);
                        insert.setString(9, keyCiphertext);
                        insert.setString(10, keyLast4);
                        insert.setString(11, now);
                        insert.setString(12, now);
                        insert.addBatch();
                        existing.add(userId + "|" + modelId);
                    }
                }
                int[] result = insert.executeBatch();
                c.commit();
                if (result.length > 0) {
                    log.warn("Schema 迁移: 旧模型接入配置迁移为自定义模型 {} 条", result.length);
                }
            } catch (Exception e) {
                c.rollback();
                throw e;
            } finally {
                c.setAutoCommit(true);
            }
        } catch (Exception e) {
            log.error("Schema 迁移失败: 旧模型接入配置迁移 - {}", e.getMessage());
        }
    }

    /** 解析 JSON 字符串数组（模型 ID 列表），容忍空白与缺失 */
    private static java.util.List<String> parseJsonArray(String json) {
        java.util.List<String> out = new java.util.ArrayList<>();
        if (json == null || json.isBlank()) return out;
        String inner = json.trim();
        if (inner.startsWith("[")) inner = inner.substring(1);
        if (inner.endsWith("]")) inner = inner.substring(0, inner.length() - 1);
        for (String part : inner.split(",")) {
            String v = part.trim().replace("\"", "");
            if (!v.isEmpty()) out.add(v);
        }
        return out;
    }

    /* ============ 课程实体化：课时挂课程 ============ */

    /**
     * 引入 Course（课程）实体后，存量课时需归属课程：
     * 1. 为每个有课时但无课程的班级建「默认课程」占位（教师可改名）
     * 2. 回填 lesson.course_id
     * 3. 重建 lesson 表：唯一约束 (class_id, lesson_no) 改为 (course_id, lesson_no)，course_id 置 NOT NULL
     */
    private void migrateLessonToCourse() {
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            String ddl = null;
            try (ResultSet rs = s.executeQuery(
                    "SELECT sql FROM sqlite_master WHERE type='table' AND name='lesson'")) {
                if (rs.next()) {
                    ddl = rs.getString(1);
                }
            }
            if (ddl == null) {
                return; // 表不存在（全新库，由 Hibernate 按新实体建）
            }
            // 唯一约束已含 course_id 说明已迁移（Hibernate 新建表或本迁移已完成）
            java.util.regex.Matcher m = java.util.regex.Pattern
                    .compile("unique\\s*\\([^)]*\\)", java.util.regex.Pattern.CASE_INSENSITIVE)
                    .matcher(ddl);
            while (m.find()) {
                if (m.group().contains("course_id")) {
                    return;
                }
            }

            // course 表由 Hibernate 按实体创建；防御性兜底
            try (ResultSet rs = s.executeQuery(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name='course'")) {
                if (!rs.next()) {
                    s.executeUpdate("CREATE TABLE course (" +
                            "id integer not null, " +
                            "class_id bigint not null, " +
                            "created_at timestamp not null, " +
                            "created_by bigint not null, " +
                            "description varchar(500), " +
                            "name varchar(255) not null, " +
                            "updated_at timestamp not null, " +
                            "primary key (id), " +
                            "constraint uk_course_class_name unique (class_id, name))");
                    log.warn("Schema 迁移: 补建 course 表");
                }
            }
            // lesson.course_id 列（Hibernate ddl-auto=update 应已补列，防御性兜底）
            ensureColumnExists("lesson", "course_id", "bigint");

            String now = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss.SSS"));
            c.setAutoCommit(false);
            try {
                // 1. 为有课时但无课程的班级建「默认课程」
                int created = s.executeUpdate("INSERT INTO course (class_id, name, description, created_by, created_at, updated_at) " +
                        "SELECT l.class_id, '默认课程', '存量课时归档课程，可按需改名', " +
                        "COALESCE((SELECT g.created_by FROM class_group g WHERE g.id = l.class_id), 0), " +
                        "'" + now + "', '" + now + "' " +
                        "FROM lesson l " +
                        "WHERE l.class_id NOT IN (SELECT class_id FROM course) " +
                        "GROUP BY l.class_id");
                if (created > 0) {
                    log.warn("Schema 迁移: 为 {} 个班级创建默认课程（归档存量课时）", created);
                }
                // 2. 回填 course_id
                s.executeUpdate("UPDATE lesson SET course_id = " +
                        "(SELECT c.id FROM course c WHERE c.class_id = lesson.class_id) " +
                        "WHERE course_id IS NULL");
                // 3. 校验无遗留 NULL
                try (ResultSet rs = c.createStatement().executeQuery(
                        "SELECT COUNT(*) FROM lesson WHERE course_id IS NULL")) {
                    if (rs.next() && rs.getInt(1) > 0) {
                        throw new IllegalStateException(rs.getInt(1) + " 条课时无归属课程，迁移中止");
                    }
                }
                // 4. 重建 lesson 表（换唯一约束 + NOT NULL）
                s.executeUpdate("DROP TABLE IF EXISTS lesson_migrated");
                s.executeUpdate("CREATE TABLE lesson_migrated (" +
                        "id integer not null, " +
                        "class_id bigint not null, " +
                        "course_id bigint not null, " +
                        "lesson_no integer not null, " +
                        "title varchar(255), " +
                        "amount_per_student bigint not null, " +
                        "status varchar(255) not null, " +
                        "dispatched_at timestamp, " +
                        "dispatched_count integer not null, " +
                        "created_at timestamp not null, " +
                        "primary key (id), " +
                        "constraint uk_lesson_course_no unique (course_id, lesson_no))");
                s.executeUpdate("INSERT INTO lesson_migrated (id, class_id, course_id, lesson_no, title, amount_per_student, status, dispatched_at, dispatched_count, created_at) " +
                        "SELECT id, class_id, course_id, lesson_no, title, amount_per_student, status, dispatched_at, dispatched_count, created_at FROM lesson");
                s.executeUpdate("DROP TABLE lesson");
                s.executeUpdate("ALTER TABLE lesson_migrated RENAME TO lesson");
                c.commit();
                log.warn("Schema 迁移: lesson 表已重建，课时归属课程（唯一约束改为 course_id + lesson_no）");
            } catch (Exception e) {
                c.rollback();
                throw e;
            } finally {
                c.setAutoCommit(true);
            }
        } catch (Exception e) {
            log.error("Schema 迁移失败: 课时归属课程 - {}", e.getMessage());
        }
    }

    /* ============ user_account 角色约束升级 ============ */

    /**
     * 历史 user_account 表的 CHECK 约束只允许 role in ('STUDENT','ADMIN')，
     * 引入 TEACHER 角色后需重建表更新约束（SQLite 不支持 ALTER 修改 CHECK）。
     * 流程：建新表（含 TEACHER 约束）- 拷贝数据 - 删旧表 - 改名，单事务保证原子性。
     */
    private void migrateUserRoleConstraint() {
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            String ddl = null;
            try (ResultSet rs = s.executeQuery(
                    "SELECT sql FROM sqlite_master WHERE type='table' AND name='user_account'")) {
                if (rs.next()) {
                    ddl = rs.getString(1);
                }
            }
            if (ddl == null || ddl.contains("'TEACHER'")) {
                return; // 表不存在（交给 Hibernate 建）或约束已支持 TEACHER
            }
            c.setAutoCommit(false);
            try {
                s.executeUpdate("DROP TABLE IF EXISTS user_account_migrated");
                s.executeUpdate("CREATE TABLE user_account_migrated (" +
                        "id integer, " +
                        "password_hash varchar(255) not null, " +
                        "role varchar(255) not null check (role in ('STUDENT','TEACHER','ADMIN')), " +
                        "token_balance bigint not null, " +
                        "username varchar(255) not null unique, " +
                        "primary key (id))");
                s.executeUpdate("INSERT INTO user_account_migrated (id, password_hash, role, token_balance, username) " +
                        "SELECT id, password_hash, role, token_balance, username FROM user_account");
                s.executeUpdate("DROP TABLE user_account");
                s.executeUpdate("ALTER TABLE user_account_migrated RENAME TO user_account");
                c.commit();
                log.warn("Schema 迁移: user_account 角色约束已升级，支持 TEACHER 角色");
            } catch (Exception e) {
                c.rollback();
                throw e;
            } finally {
                c.setAutoCommit(true);
            }
        } catch (Exception e) {
            log.error("Schema 迁移失败: user_account 角色约束升级 - {}", e.getMessage());
        }
    }

    /* ============ 转账记录类型约束 ============ */

    /**
     * transfer_record.type 的 CHECK 约束需随枚举扩展：ADMIN_ADJUST（管理员增减积分）为后增类型，
     * 旧库约束仅含 6 个值，插入时报 SQLITE_CONSTRAINT_CHECK。此处幂等重建表补齐全部类型。
     */
    private void migrateTransferRecordTypeConstraint() {
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            String ddl = null;
            try (ResultSet rs = s.executeQuery(
                    "SELECT sql FROM sqlite_master WHERE type='table' AND name='transfer_record'")) {
                if (rs.next()) {
                    ddl = rs.getString(1);
                }
            }
            if (ddl == null || ddl.contains("'LESSON_SETTLE'")) {
                return; // 表不存在（交给 Hibernate 建）或约束已支持 LESSON_SETTLE
            }
            c.setAutoCommit(false);
            try {
                s.executeUpdate("DROP TABLE IF EXISTS transfer_record_migrated");
                s.executeUpdate("CREATE TABLE transfer_record_migrated (" +
                        "id integer, " +
                        "amount bigint not null, " +
                        "class_id bigint, " +
                        "created_at varchar(255) not null, " +
                        "lesson_id bigint, " +
                        "note TEXT, " +
                        "operator_id bigint, " +
                        "type varchar(255) not null check (type in ('TRANSFER_OUT','RECYCLE_IN'," +
                        "'LESSON_DISPATCH','TEMP_TOKEN_OUT','TEMP_TOKEN_RECYCLE'," +
                        "'REQUEST_GRANT','ADMIN_ADJUST','LESSON_SETTLE')), " +
                        "user_id bigint, " +
                        "username varchar(255), " +
                        "primary key (id))");
                s.executeUpdate("INSERT INTO transfer_record_migrated " +
                        "(id, amount, class_id, created_at, lesson_id, note, operator_id, type, user_id, username) " +
                        "SELECT id, amount, class_id, created_at, lesson_id, note, operator_id, type, user_id, username " +
                        "FROM transfer_record");
                s.executeUpdate("DROP TABLE transfer_record");
                s.executeUpdate("ALTER TABLE transfer_record_migrated RENAME TO transfer_record");
                c.commit();
                log.warn("Schema 迁移: transfer_record 类型约束已升级，支持 LESSON_SETTLE");
            } catch (Exception e) {
                c.rollback();
                throw e;
            } finally {
                c.setAutoCommit(true);
            }
        } catch (Exception e) {
            log.error("Schema 迁移失败: transfer_record 类型约束升级 - {}", e.getMessage());
        }
    }

    /* ============ 一生一班约束 ============ */

    private void enforceOneStudentOneClass() {
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            int deleted = s.executeUpdate(
                    "DELETE FROM class_student WHERE id NOT IN " +
                    "(SELECT MIN(id) FROM class_student GROUP BY student_id)");
            if (deleted > 0) {
                log.warn("Schema 迁移: 一生一班清理删除 {} 条重复班级记录", deleted);
            }
            s.executeUpdate(
                    "CREATE UNIQUE INDEX IF NOT EXISTS idx_class_student_student_unique " +
                    "ON class_student(student_id)");
        } catch (Exception e) {
            log.error("Schema 迁移失败: class_student 一生一班约束 - {}", e.getMessage());
        }
    }

    /* ============ 时间戳修复 ============ */

    private void repairNullTimestamps(String table) {
        String now = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss.SSS"));
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            for (String col : new String[]{"created_at", "updated_at"}) {
                try {
                    int n = s.executeUpdate(
                            "UPDATE " + table + " SET " + col + " = '" + now + "' " +
                            "WHERE " + col + " IS NULL OR " + col + " = ''");
                    if (n > 0) {
                        log.warn("Schema 迁移: {}.{} 修复 {} 条 NULL 记录", table, col, n);
                    }
                } catch (Exception ignored) {
                    // 列不存在等情况忽略
                }
            }
        } catch (Exception e) {
            log.error("Schema 迁移失败: {} 时间戳修复 - {}", table, e.getMessage());
        }
    }

    /**
     * SQLite + Hibernate 方言要求时间戳 TEXT 列为 'yyyy-MM-dd HH:mm:ss.SSS' 格式；
     * 无毫秒或 ISO 'T' 分隔符的值会被静默读成 NULL，在此统一修复。
     */
    private void normalizeTimestampFormat() {
        String[] tables = {"class_group", "class_student", "lesson", "course", "transfer_record",
                "user_account", "generation_job", "token_record", "temp_token"};
        String[] columns = {"created_at", "updated_at", "dispatched_at", "occurred_at"};
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            DatabaseMetaData meta = c.getMetaData();
            for (String table : tables) {
                for (String col : columns) {
                    try (ResultSet rs = meta.getColumns(null, null, table, col)) {
                        if (!rs.next()) {
                            continue; // 该表无此列
                        }
                    }
                    s.executeUpdate("UPDATE " + table + " SET " + col + " = REPLACE(" + col + ", 'T', ' ') " +
                            "WHERE " + col + " LIKE '____-__-__T%'");
                    s.executeUpdate("UPDATE " + table + " SET " + col + " = " + col + " || '.000' " +
                            "WHERE " + col + " LIKE '____-__-__ __:__:__'");
                }
            }
        } catch (Exception e) {
            log.error("Schema 迁移失败: 时间戳格式归一 - {}", e.getMessage());
        }
    }

    /* ============ 通用工具 ============ */

    private void dropTableIfExists(String table) {
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.executeUpdate("DROP TABLE IF EXISTS " + table);
            log.warn("Schema 迁移: 丢弃旧表 {}", table);
        } catch (Exception e) {
            log.error("Schema 迁移失败: 删除表 {} - {}", table, e.getMessage());
        }
    }

    /**
     * 专业分镜字段补列（全部可空，旧数据保持 NULL，前端按「未标注」降级）
     */
    private void ensureShotProfessionalColumns() {
        ensureColumnExists("shot", "shot_size", "VARCHAR(32)");
        ensureColumnExists("shot", "camera_angle", "VARCHAR(32)");
        ensureColumnExists("shot", "camera_move", "VARCHAR(32)");
        ensureColumnExists("shot", "composition", "VARCHAR(32)");
        ensureColumnExists("shot", "lighting", "VARCHAR(32)");
        ensureColumnExists("shot", "color_tone", "VARCHAR(32)");
        ensureColumnExists("shot", "action", "TEXT");
        ensureColumnExists("shot", "dialogue", "TEXT");
        ensureColumnExists("shot", "narration", "TEXT");
        ensureColumnExists("shot", "sound_effect", "TEXT");
        ensureColumnExists("shot", "bgm", "TEXT");
        ensureColumnExists("shot", "duration_sec", "INTEGER");
        ensureColumnExists("shot", "emotion", "VARCHAR(32)");
        ensureColumnExists("shot", "transition", "VARCHAR(32)");
        ensureColumnExists("shot", "setting_ids", "TEXT");
        ensureColumnExists("shot", "auto_filled", "INTEGER");
    }

    /**
     * 设定集专业字段补列
     */
    private void ensureSettingCollectionColumns() {
        ensureColumnExists("setting", "attributes_json", "TEXT");
        ensureColumnExists("setting", "ref_image_refs", "TEXT");
        ensureColumnExists("setting", "three_view_refs", "TEXT");
        ensureColumnExists("setting", "voice_id", "VARCHAR(64)");
        ensureColumnExists("setting", "audio_refs", "TEXT");
        ensureColumnExists("setting", "locked", "INTEGER");
        ensureColumnExists("setting", "updated_at", "DATETIME");
    }

    /**
     * 项目 Home / 剧集积分模型补列
     * <p>
     * project.last_episode_id / last_opened_at（继续创作指针）、
     * episode.source / points_used（来源与本集实际消耗积分）、
     * generation_job.episode_id（任务归属剧集）。
     * <p>
     * 幂等：列已存在则跳过；source 按「是否为主画布」回填（主画布 = SYSTEM，其余 = USER），
     * points_used 回填 0，历史积分不做追溯重算。
     */
    private void ensureProjectHomeColumns() {
        ensureColumnExists("project", "last_episode_id", "INTEGER");
        ensureColumnExists("project", "last_opened_at", "DATETIME");
        ensureColumnExists("episode", "source", "VARCHAR(20)");
        ensureColumnExists("episode", "points_used", "INTEGER");
        ensureColumnExists("generation_job", "episode_id", "INTEGER");
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.executeUpdate("UPDATE episode SET source = 'SYSTEM' WHERE source IS NULL AND id IN "
                    + "(SELECT episode_id FROM canvas_layout WHERE is_main = 1 AND episode_id IS NOT NULL)");
            s.executeUpdate("UPDATE episode SET source = 'USER' WHERE source IS NULL");
            s.executeUpdate("UPDATE episode SET points_used = 0 WHERE points_used IS NULL");
        } catch (Exception e) {
            log.warn("Schema 迁移: 剧集来源/积分回填失败 - {}", e.getMessage());
        }
    }

    /**
     * Flow 画布并发控制与多节点并行任务补列与索引（幂等）
     */
    private void ensureFlowCanvasColumns() {
        ensureColumnExists("workspace_workflow_graph", "version", "INTEGER");
        ensureColumnExists("generation_job", "wf_node_id", "VARCHAR(64)");
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.executeUpdate("UPDATE workspace_workflow_graph SET version = 1 WHERE version IS NULL");
            s.executeUpdate("CREATE INDEX IF NOT EXISTS idx_gen_job_wf_node "
                    + "ON generation_job (target_type, target_id, wf_node_id, status)");
        } catch (Exception e) {
            log.warn("Schema 迁移: Flow 画布版本/并行任务索引补齐失败 - {}", e.getMessage());
        }
    }

    /**
     * 个性化模块（Personal Skills + Personal Assets/IP）增量列与索引补齐（100% 可空、零 CHECK 修改、幂等）
     * 注意：绝不在持有外层 Connection 时嵌套调用 ensureColumnExists，防止单连接 SQLite 连接池死锁。
     */
    private void ensurePersonalizationAndLibraryColumns() {
        try {
            if (tableExists("skill_library_item")) {
                ensureColumnExists("skill_library_item", "owner_id", "BIGINT");
                ensureColumnExists("skill_library_item", "skill_type", "VARCHAR(24)");
                ensureColumnExists("skill_library_item", "prompt_fragment", "TEXT");
                ensureColumnExists("skill_library_item", "ref_assets_json", "TEXT");
                ensureColumnExists("skill_library_item", "default_params_json", "TEXT");
                ensureColumnExists("skill_library_item", "forked_from_id", "BIGINT");
                try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
                    s.executeUpdate("CREATE INDEX IF NOT EXISTS idx_skill_library_owner ON skill_library_item (owner_id)");
                }
            }
            if (tableExists("asset")) {
                ensureColumnExists("asset", "owner_id", "BIGINT");
                ensureColumnExists("asset", "ip_kind", "VARCHAR(24)");
                ensureColumnExists("asset", "description", "VARCHAR(240)");
                ensureColumnExists("asset", "pinned", "INTEGER");
                ensureColumnExists("asset", "source_project_id", "BIGINT");
                ensureColumnExists("asset", "meta_json", "TEXT");
                try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
                    s.executeUpdate("CREATE INDEX IF NOT EXISTS idx_asset_scope_owner_kind ON asset (scope, owner_id, ip_kind)");
                }
            }
        } catch (Exception e) {
            log.warn("Schema 迁移: 个性化模块列/索引补齐失败 - {}", e.getMessage());
        }
    }

    /**
     * 一次性幂等迁移：将旧版 workshop `skill` 表中用户自建的风格预设复制到统一 `skill_library_item` 表（skill_type='STYLE'）。
     * 仅在 `skill` 与 `skill_library_item` 均存在且对应 `external_id` 尚未写入时执行。
     */
    private void migrateLegacyWorkshopSkillsToLibrary() {
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            if (!tableExists(c, "skill") || !tableExists(c, "skill_library_item")) {
                return;
            }
            Set<String> existingExtIds = new HashSet<>();
            try (ResultSet rs = s.executeQuery(
                    "SELECT external_id FROM skill_library_item WHERE external_id LIKE 'usr_%_legacy_%'")) {
                while (rs.next()) {
                    existingExtIds.add(rs.getString(1));
                }
            }

            List<Object[]> legacyRows = new ArrayList<>();
            String selectSql = "SELECT id, owner_id, name, description, prompt_fragment, "
                    + "default_model, default_resolution, default_duration, applies_to, preview_ref, "
                    + "created_at, updated_at "
                    + "FROM skill WHERE owner_id IS NOT NULL AND (is_system = 0 OR is_system IS NULL)";
            try (ResultSet rs = s.executeQuery(selectSql)) {
                while (rs.next()) {
                    legacyRows.add(new Object[]{
                            rs.getLong("id"),
                            rs.getLong("owner_id"),
                            rs.getString("name"),
                            rs.getString("description"),
                            rs.getString("prompt_fragment"),
                            rs.getString("default_model"),
                            rs.getString("default_resolution"),
                            rs.getObject("default_duration"),
                            rs.getString("applies_to"),
                            rs.getString("preview_ref"),
                            rs.getString("created_at"),
                            rs.getString("updated_at")
                    });
                }
            }
            if (legacyRows.isEmpty()) {
                return;
            }

            String now = LocalDateTime.now().format(SQLITE_TS_FMT);
            String insertSql = "INSERT INTO skill_library_item ("
                    + "external_id, name, description, cover_url, content_md, ref_count, token_estimate, "
                    + "owner_id, skill_type, prompt_fragment, default_params_json, created_at, updated_at"
                    + ") VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)";

            int inserted = 0;
            c.setAutoCommit(false);
            try (PreparedStatement ps = c.prepareStatement(insertSql)) {
                for (Object[] row : legacyRows) {
                    long id = (Long) row[0];
                    long ownerId = (Long) row[1];
                    String externalId = "usr_" + ownerId + "_legacy_" + id;
                    if (existingExtIds.contains(externalId)) {
                        continue;
                    }
                    String name = row[2] != null && !((String) row[2]).isBlank()
                            ? ((String) row[2]).trim()
                            : ("个人风格 #" + id);
                    String description = (String) row[3];
                    String promptFragment = (String) row[4];
                    String defaultModel = (String) row[5];
                    String defaultResolution = (String) row[6];
                    Integer defaultDuration = row[7] instanceof Number n ? n.intValue() : null;
                    String appliesTo = (String) row[8];
                    String previewRef = (String) row[9];
                    String createdAt = normalizeSqliteTimestamp((String) row[10], now);
                    String updatedAt = normalizeSqliteTimestamp((String) row[11], createdAt);

                    String coverUrl = null;
                    if (previewRef != null && !previewRef.isBlank()) {
                        String p = previewRef.trim();
                        if (p.startsWith("http://") || p.startsWith("https://") || p.startsWith("/api/files/")) {
                            coverUrl = p;
                        } else {
                            coverUrl = "/api/files/" + p;
                        }
                    }

                    String defaultParamsJson = null;
                    Map<String, Object> params = new LinkedHashMap<>();
                    if (defaultModel != null && !defaultModel.isBlank()) params.put("model", defaultModel.trim());
                    if (defaultResolution != null && !defaultResolution.isBlank()) params.put("resolution", defaultResolution.trim());
                    if (defaultDuration != null) params.put("durationSec", defaultDuration);
                    if (appliesTo != null && !appliesTo.isBlank()) params.put("appliesTo", appliesTo.trim());
                    if (!params.isEmpty()) {
                        defaultParamsJson = JSON_MAPPER.writeValueAsString(params);
                    }

                    ps.setString(1, externalId);
                    ps.setString(2, name.length() > 200 ? name.substring(0, 200) : name);
                    ps.setString(3, description);
                    ps.setString(4, coverUrl);
                    ps.setString(5, null);
                    ps.setInt(6, 0);
                    ps.setInt(7, 0);
                    ps.setLong(8, ownerId);
                    ps.setString(9, "STYLE");
                    ps.setString(10, promptFragment);
                    ps.setString(11, defaultParamsJson);
                    ps.setString(12, createdAt);
                    ps.setString(13, updatedAt);
                    ps.addBatch();
                    existingExtIds.add(externalId);
                    inserted++;
                }
                if (inserted > 0) {
                    ps.executeBatch();
                }
                c.commit();
                if (inserted > 0) {
                    log.warn("Schema 迁移: 旧版用户风格预设迁移至 skill_library_item {} 条", inserted);
                }
            } catch (Exception e) {
                c.rollback();
                throw e;
            } finally {
                c.setAutoCommit(true);
            }
        } catch (Exception e) {
            log.warn("Schema 迁移: 旧版用户风格预设迁移跳过或失败 - {}", e.getMessage());
        }
    }

    private boolean tableExists(String tableName) {
        try (Connection c = dataSource.getConnection()) {
            return tableExists(c, tableName);
        } catch (Exception e) {
            return false;
        }
    }

    private static boolean tableExists(Connection c, String tableName) {
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT name FROM sqlite_master WHERE type='table' AND name=?")) {
            ps.setString(1, tableName);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next();
            }
        } catch (Exception e) {
            return false;
        }
    }

    private static String normalizeSqliteTimestamp(String raw, String fallback) {
        if (raw == null || raw.isBlank()) {
            return fallback;
        }
        String s = raw.trim().replace('T', ' ');
        if (s.length() == 19) {
            return s + ".000";
        }
        if (s.length() > 23) {
            return s.substring(0, 23);
        }
        return s;
    }

    private void ensureProjectFolderColumns() {
        ensureColumnExists("project", "folder_id", "BIGINT");
        ensureColumnExists("workspace_node", "folder_id", "BIGINT");
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.executeUpdate("CREATE INDEX IF NOT EXISTS idx_project_folder_id ON project(folder_id)");
            s.executeUpdate("CREATE INDEX IF NOT EXISTS idx_ws_node_folder_id ON workspace_node(folder_id)");
        } catch (Exception e) {
            log.debug("Skip project_folder index creation: {}", e.getMessage());
        }
    }

    private void ensureColumnExists(String table, String column, String type) {
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            DatabaseMetaData meta = c.getMetaData();
            try (ResultSet rs = meta.getColumns(null, null, table, column)) {
                if (rs.next()) {
                    return; // 列已存在
                }
            }
            log.warn("Schema 迁移: {}.{} 列不存在，补列中...", table, column);
            s.executeUpdate("ALTER TABLE " + table + " ADD COLUMN " + column + " " + type);
            log.warn("Schema 迁移: 为 {}.{} 补列成功", table, column);
        } catch (Exception e) {
            log.error("Schema 迁移失败: {}.{} - {}", table, column, e.getMessage());
        }
    }
}