package com.aigc.platform.shared.config;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * 全局 LocalDateTime 转换器
 * 确保 LocalDateTime 以字符串格式存储在 SQLite 中，而非毫秒时间戳
 */
@Converter(autoApply = true)
public class LocalDateTimeConverter implements AttributeConverter<LocalDateTime, String> {

    private static final DateTimeFormatter FORMATTER = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss.SSS");

    @Override
    public String convertToDatabaseColumn(LocalDateTime attribute) {
        return attribute == null ? null : attribute.format(FORMATTER);
    }

    @Override
    public LocalDateTime convertToEntityAttribute(String dbData) {
        if (dbData == null || dbData.isEmpty()) return null;
        try {
            return LocalDateTime.parse(dbData, FORMATTER);
        } catch (Exception e) {
            // 兼容旧格式：尝试 ISO 格式
            try {
                return LocalDateTime.parse(dbData);
            } catch (Exception e2) {
                // 兼容毫秒时间戳格式
                try {
                    long ts = Long.parseLong(dbData);
                    if (ts < 10000000000L) ts *= 1000;
                    return LocalDateTime.ofInstant(
                        java.time.Instant.ofEpochMilli(ts),
                        java.time.ZoneId.systemDefault()
                    );
                } catch (Exception e3) {
                    return null;
                }
            }
        }
    }
}
