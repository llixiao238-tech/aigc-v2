package com.aigc.platform.shared.config;

import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import javax.sql.DataSource;

/**
 * 数据库初始化器
 * 在应用完全启动后检查并补充 Hibernate ddl-auto 可能遗漏的列
 * 使用 ApplicationRunner 而非 @PostConstruct，避免与 Hibernate schema 初始化竞争
 */
@Slf4j
@Component
public class DatabaseInitializer implements ApplicationRunner {

    private final DataSource dataSource;

    public DatabaseInitializer(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    @Override
    public void run(ApplicationArguments args) {
        ensureColumn("asset", "thumbnail_ref", "TEXT");
    }

    /**
     * 检查表中是否存在某列，不存在则添加
     */
    private void ensureColumn(String table, String column, String type) {
        try (Connection conn = dataSource.getConnection();
             Statement stmt = conn.createStatement()) {

            // 检查列是否已存在
            boolean columnExists = false;
            try (ResultSet rs = stmt.executeQuery("PRAGMA table_info(" + table + ")")) {
                while (rs.next()) {
                    if (column.equalsIgnoreCase(rs.getString("name"))) {
                        columnExists = true;
                        break;
                    }
                }
            }

            if (!columnExists) {
                // 列不存在，执行 ALTER TABLE 添加
                String sql = "ALTER TABLE " + table + " ADD COLUMN " + column + " " + type;
                stmt.execute(sql);
                log.info("DatabaseInitializer: added column {}.{} ({})", table, column, type);
            } else {
                log.debug("DatabaseInitializer: column {}.{} already exists, skipping", table, column);
            }

        } catch (Exception e) {
            log.warn("DatabaseInitializer: failed to ensure column {}.{}: {}", table, column, e.getMessage());
        }
    }
}
