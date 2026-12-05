package com.aigc.platform.account;

import com.aigc.platform.shared.common.BusinessException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 课时服务
 * 课时挂课程（课程属于班级），是 Token 分配计划的单位：教师按课程排课时表，按课时给全班统一发放额度
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class LessonService {

    private final LessonRepository lessonRepository;
    private final CourseRepository courseRepository;
    private final ClassGroupRepository classGroupRepository;
    private final ClassStudentRepository classStudentRepository;
    private final UserAccountRepository userAccountRepository;
    private final TransferRecordRepository transferRecordRepository;
    private final ClassGroupService classGroupService;

    /**
     * 批量创建课时（挂课程，从该课程当前最大课时号顺延）
     */
    @Transactional
    public List<Lesson> batchCreateLessons(Long courseId, int count, Long amountPerStudent,
                                           String titlePrefix, UserAccount operator) {
        Course course = courseRepository.findById(courseId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "课程不存在"));
        classGroupService.requireClassAccess(course.getClassId(), operator);
        if (count < 1 || count > 60) {
            throw new BusinessException("INVALID", "单次创建课时数需在 1-60 之间");
        }
        if (amountPerStudent == null || amountPerStudent <= 0) {
            throw new BusinessException("INVALID", "每人额度必须大于 0");
        }

        int nextNo = lessonRepository.findByCourseIdOrderByLessonNoAsc(courseId).stream()
                .mapToInt(Lesson::getLessonNo)
                .max()
                .orElse(0) + 1;

        for (int i = 0; i < count; i++) {
            Lesson lesson = Lesson.builder()
                    .classId(course.getClassId())
                    .courseId(courseId)
                    .lessonNo(nextNo + i)
                    .title(buildTitle(titlePrefix, nextNo + i))
                    .amountPerStudent(amountPerStudent)
                    .status(Lesson.Status.PLANNED)
                    .build();
            lessonRepository.save(lesson);
        }
        log.info("Batch created {} lessons for course {} (from no.{}, {} per student) by {}",
                count, courseId, nextNo, amountPerStudent, operator.getId());
        return lessonRepository.findByCourseIdOrderByLessonNoAsc(courseId);
    }

    /**
     * 课时列表（按课程）
     */
    @Transactional(readOnly = true)
    public List<Lesson> getLessons(Long courseId, UserAccount operator) {
        Course course = courseRepository.findById(courseId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "课程不存在"));
        classGroupService.requireClassAccess(course.getClassId(), operator);
        return lessonRepository.findByCourseIdOrderByLessonNoAsc(courseId);
    }

    /**
     * 编辑课时（仅待发放状态可编辑）
     */
    @Transactional
    public Lesson updateLesson(Long lessonId, String title, Long amountPerStudent, UserAccount operator) {
        Lesson lesson = requirePlanned(lessonId);
        classGroupService.requireClassAccess(lesson.getClassId(), operator);
        if (title != null && !title.isBlank()) {
            lesson.setTitle(title.trim());
        }
        if (amountPerStudent != null) {
            if (amountPerStudent <= 0) {
                throw new BusinessException("INVALID", "每人额度必须大于 0");
            }
            lesson.setAmountPerStudent(amountPerStudent);
        }
        return lessonRepository.save(lesson);
    }

    /**
     * 删除课时（仅待发放状态可删除）
     */
    @Transactional
    public void deleteLesson(Long lessonId, UserAccount operator) {
        Lesson lesson = requirePlanned(lessonId);
        classGroupService.requireClassAccess(lesson.getClassId(), operator);
        lessonRepository.delete(lesson);
        log.info("Lesson {} deleted", lessonId);
    }

    /**
     * 按课时发放：班级余额 -> 全班每名学生
     */
    @Transactional
    public Lesson dispatchLesson(Long lessonId, UserAccount operator) {
        Lesson lesson = lessonRepository.findById(lessonId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "课时不存在"));
        classGroupService.requireClassAccess(lesson.getClassId(), operator);
        if (lesson.getStatus() == Lesson.Status.SETTLED) {
            throw new BusinessException("ALREADY_SETTLED", "该课时已结课，不能再次发放");
        }
        if (lesson.getStatus() == Lesson.Status.DISPATCHED) {
            throw new BusinessException("ALREADY_DISPATCHED", "该课时已发放，不能重复发放");
        }

        ClassGroup group = classGroupRepository.findById(lesson.getClassId())
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "班级不存在"));
        List<ClassStudent> students = classStudentRepository.findByClassId(lesson.getClassId());
        if (students.isEmpty()) {
            throw new BusinessException("NO_STUDENTS", "班级暂无学生，请先添加学生");
        }

        // 兜底：上一课时若未结课，学生身上的剩余额度先回收到班级，保证本课时起点干净
        DrainResult residual = drainStudentBalances(students);
        if (residual.recovered() > 0 || residual.writtenOff() > 0) {
            group.setTokenBalance(group.getTokenBalance() + residual.recovered());
            group.setUpdatedAt(LocalDateTime.now());
            classGroupRepository.save(group);
            transferRecordRepository.save(TransferRecord.builder()
                    .type(TransferRecord.Type.LESSON_SETTLE)
                    .classId(lesson.getClassId())
                    .lessonId(lesson.getId())
                    .amount(residual.recovered())
                    .note("发放第" + lesson.getLessonNo() + "课时前回收上节剩余："
                            + residual.recovered() + " 分（" + residual.students() + " 人）"
                            + (residual.writtenOff() > 0 ? "，另抹平负余额 " + residual.writtenOff() + " 分" : ""))
                    .operatorId(operator.getId())
                    .build());
            log.info("Lesson {} dispatch pre-recover: {} tokens from {} students, writtenOff={}",
                    lessonId, residual.recovered(), residual.students(), residual.writtenOff());
        }

        long total = lesson.getAmountPerStudent() * students.size();
        if (group.getTokenBalance() < total) {
            throw new BusinessException("INSUFFICIENT",
                    "班级余额不足：需发放 " + total + "（" + lesson.getAmountPerStudent() + " × "
                            + students.size() + " 人），当前余额 " + group.getTokenBalance() + "，请先划拨");
        }

        // 班级扣款
        group.setTokenBalance(group.getTokenBalance() - total);
        group.setUpdatedAt(LocalDateTime.now());
        classGroupRepository.save(group);

        // 每名学生加款
        for (ClassStudent cs : students) {
            userAccountRepository.findById(cs.getStudentId()).ifPresent(student -> {
                student.setTokenBalance(student.getTokenBalance() + lesson.getAmountPerStudent());
                userAccountRepository.save(student);
            });
        }

        // 更新课时状态
        lesson.setStatus(Lesson.Status.DISPATCHED);
        lesson.setDispatchedAt(LocalDateTime.now());
        lesson.setDispatchedCount(students.size());
        lessonRepository.save(lesson);

        // 落账本
        transferRecordRepository.save(TransferRecord.builder()
                .type(TransferRecord.Type.LESSON_DISPATCH)
                .classId(lesson.getClassId())
                .lessonId(lesson.getId())
                .amount(total)
                .note("第" + lesson.getLessonNo() + "课时发放：" + lesson.getAmountPerStudent()
                        + " × " + students.size() + " 人")
                .operatorId(operator.getId())
                .build());

        log.info("Lesson {} dispatched: class={}, total={} tokens to {} students",
                lessonId, lesson.getClassId(), total, students.size());
        return lesson;
    }

    /**
     * 课时结课：把全班学生剩余额度回收到班级，课时置为已结课。
     * 回收后学生余额归零，下一次发放从干净起点开始。
     */
    @Transactional
    public SettleResult settleLesson(Long lessonId, UserAccount operator) {
        Lesson lesson = lessonRepository.findById(lessonId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "课时不存在"));
        classGroupService.requireClassAccess(lesson.getClassId(), operator);
        if (lesson.getStatus() == Lesson.Status.SETTLED) {
            throw new BusinessException("ALREADY_SETTLED", "该课时已结课，无需重复操作");
        }
        if (lesson.getStatus() != Lesson.Status.DISPATCHED) {
            throw new BusinessException("NOT_DISPATCHED", "该课时尚未发放，无需结课");
        }

        ClassGroup group = classGroupRepository.findById(lesson.getClassId())
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "班级不存在"));
        List<ClassStudent> students = classStudentRepository.findByClassId(lesson.getClassId());

        DrainResult drain = drainStudentBalances(students);

        group.setTokenBalance(group.getTokenBalance() + drain.recovered());
        group.setUpdatedAt(LocalDateTime.now());
        classGroupRepository.save(group);

        lesson.setStatus(Lesson.Status.SETTLED);
        lesson.setSettledAt(LocalDateTime.now());
        lesson.setSettledAmount(drain.recovered());
        lessonRepository.save(lesson);

        transferRecordRepository.save(TransferRecord.builder()
                .type(TransferRecord.Type.LESSON_SETTLE)
                .classId(lesson.getClassId())
                .lessonId(lesson.getId())
                .amount(drain.recovered())
                .note("第" + lesson.getLessonNo() + "课时结课：回收 " + drain.students() + " 人剩余 "
                        + drain.recovered() + " 分"
                        + (drain.writtenOff() > 0 ? "，另抹平负余额 " + drain.writtenOff() + " 分" : ""))
                .operatorId(operator.getId())
                .build());

        log.info("Lesson {} settled: recovered {} tokens from {} students (writtenOff={}), class {} balance now {}",
                lessonId, drain.recovered(), drain.students(), drain.writtenOff(),
                lesson.getClassId(), group.getTokenBalance());

        return new SettleResult(lesson.getId(), lesson.getLessonNo(), drain.students(),
                drain.recovered(), drain.writtenOff(), group.getTokenBalance());
    }

    /**
     * 回收全班学生余额：正数累计后归零，负数直接抹平到 0（不计入回收额，由平台承担）
     */
    private DrainResult drainStudentBalances(List<ClassStudent> students) {
        long recovered = 0L;
        long writtenOff = 0L;
        int touched = 0;
        for (ClassStudent cs : students) {
            UserAccount student = userAccountRepository.findById(cs.getStudentId()).orElse(null);
            if (student == null) {
                continue;
            }
            Long raw = student.getTokenBalance();
            long balance = raw == null ? 0L : raw;
            if (balance > 0) {
                recovered += balance;
                student.setTokenBalance(0L);
                userAccountRepository.save(student);
                touched++;
            } else if (balance < 0) {
                writtenOff += -balance;
                student.setTokenBalance(0L);
                userAccountRepository.save(student);
            }
        }
        return new DrainResult(touched, recovered, writtenOff);
    }

    /** 余额回收结果 */
    private record DrainResult(int students, long recovered, long writtenOff) {
    }

    /** 结课结果（回给前端展示） */
    public record SettleResult(Long lessonId, Integer lessonNo, int studentCount,
                               long recovered, long writtenOff, long classBalance) {
    }

    private Lesson requirePlanned(Long lessonId) {
        Lesson lesson = lessonRepository.findById(lessonId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "课时不存在"));
        if (lesson.getStatus() == Lesson.Status.DISPATCHED) {
            throw new BusinessException("ALREADY_DISPATCHED", "已发放的课时不可修改或删除");
        }
        return lesson;
    }

    private String buildTitle(String prefix, int lessonNo) {
        String base = prefix != null && !prefix.isBlank() ? prefix.trim() : "实践课时";
        return base + " · 第" + lessonNo + "课时";
    }
}
