package com.aigc.platform.account;

import jakarta.persistence.*;
import lombok.*;

/**
 * 班级-学生关联实体
 * 规则：一生一班（一名学生同一时间只能属于一个班级），student_id 全局唯一
 */
@Entity
@Table(name = "class_student", uniqueConstraints = {
        @UniqueConstraint(columnNames = {"student_id"})
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ClassStudent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "class_id", nullable = false)
    private Long classId;

    @Column(name = "student_id", nullable = false)
    private Long studentId;

    /** 冗余学生名，方便查询 */
    @Column(nullable = false)
    private String studentName;
}