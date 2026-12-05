package com.aigc.platform.account;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.token.TokenRecord;
import com.aigc.platform.shared.token.TokenRecordRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 班级管理服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ClassGroupService {

    private final ClassGroupRepository classGroupRepository;
    private final ClassStudentRepository classStudentRepository;
    private final UserAccountRepository userAccountRepository;
    private final TempTokenRepository tempTokenRepository;
    private final TokenRequestRepository tokenRequestRepository;
    private final TokenRecordRepository tokenRecordRepository;
    private final GenerationJobRepository generationJobRepository;
    private final TransferRecordRepository transferRecordRepository;
    private final AccountService accountService;

    // ==================== 班级管理 ====================

    @Transactional
    public ClassGroup createClass(String name, Long adminId) {
        if (classGroupRepository.findByCreatedByOrderByCreatedAtDesc(adminId).stream()
                .anyMatch(c -> c.getName().equals(name))) {
            throw new BusinessException("DUPLICATE", "班级名称已存在");
        }
        LocalDateTime now = LocalDateTime.now();
        ClassGroup group = ClassGroup.builder()
                .name(name)
                .tokenBalance(0L)
                .createdBy(adminId)
                .createdAt(now)
                .updatedAt(now)
                .build();
        return classGroupRepository.save(group);
    }

    /**
     * 班级列表：教师只看自己创建的，平台管理员看全部
     */
    @Transactional(readOnly = true)
    public List<ClassGroup> listClasses(UserAccount operator) {
        if (operator.getRole() == UserAccount.Role.ADMIN) {
            return classGroupRepository.findAll().stream()
                    .sorted((a, b) -> b.getCreatedAt().compareTo(a.getCreatedAt()))
                    .toList();
        }
        return classGroupRepository.findByCreatedByOrderByCreatedAtDesc(operator.getId());
    }

    @Transactional(readOnly = true)
    public List<ClassGroup> getMyClasses(Long adminId) {
        return classGroupRepository.findByCreatedByOrderByCreatedAtDesc(adminId);
    }

    /**
     * 班级访问控制：教师仅限自己创建的班级，平台管理员可访问任意班级
     */
    public ClassGroup requireClassAccess(Long classId, UserAccount operator) {
        ClassGroup group = classGroupRepository.findById(classId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "班级不存在"));
        if (operator.getRole() == UserAccount.Role.TEACHER
                && !group.getCreatedBy().equals(operator.getId())) {
            throw new BusinessException("FORBIDDEN", "只能操作自己创建的班级");
        }
        return group;
    }

    @Transactional(readOnly = true)
    public ClassGroup getClassById(Long classId, UserAccount operator) {
        return requireClassAccess(classId, operator);
    }

    /**
     * 老师划拨 Token 到班级
     */
    @Transactional
    public ClassGroup transferToClass(Long classId, Long amount, UserAccount operator) {
        ClassGroup group = requireClassAccess(classId, operator);
        UserAccount admin = userAccountRepository.findById(operator.getId())
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "管理员不存在"));
        if (amount == null || amount <= 0) {
            throw new BusinessException("INVALID", "划拨金额必须大于 0");
        }
        if (admin.getTokenBalance() < amount) {
            throw new BusinessException("INSUFFICIENT", "管理员积分余额不足");
        }
        admin.setTokenBalance(admin.getTokenBalance() - amount);
        group.setTokenBalance(group.getTokenBalance() + amount);
        group.setUpdatedAt(LocalDateTime.now());
        userAccountRepository.save(admin);
        ClassGroup saved = classGroupRepository.save(group);

        // 落账本
        transferRecordRepository.save(TransferRecord.builder()
                .type(TransferRecord.Type.TRANSFER_OUT)
                .classId(classId)
                .userId(operator.getId())
                .username(admin.getUsername())
                .amount(amount)
                .note("划拨到班级「" + group.getName() + "」")
                .operatorId(operator.getId())
                .build());
        log.info("Admin {} transferred {} tokens to class {}", operator.getId(), amount, classId);
        return saved;
    }

    /**
     * 班级改名
     */
    @Transactional
    public ClassGroup renameClass(Long classId, String newName, UserAccount operator) {
        if (newName == null || newName.trim().isEmpty()) {
            throw new BusinessException("INVALID", "班级名称不能为空");
        }
        ClassGroup group = requireClassAccess(classId, operator);
        String name = newName.trim();
        classGroupRepository.findByName(name).ifPresent(other -> {
            if (!other.getId().equals(classId)) {
                throw new BusinessException("DUPLICATE", "班级名称已存在");
            }
        });
        group.setName(name);
        group.setUpdatedAt(LocalDateTime.now());
        return classGroupRepository.save(group);
    }

    /**
     * 回收班级余额到管理员账户
     */
    @Transactional
    public ClassGroup recycleFromClass(Long classId, Long amount, UserAccount operator) {
        ClassGroup group = requireClassAccess(classId, operator);
        UserAccount admin = userAccountRepository.findById(operator.getId())
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "管理员不存在"));
        if (amount == null || amount <= 0) {
            throw new BusinessException("INVALID", "回收金额必须大于 0");
        }
        if (group.getTokenBalance() < amount) {
            throw new BusinessException("INSUFFICIENT", "班级余额不足，当前余额 " + group.getTokenBalance());
        }
        group.setTokenBalance(group.getTokenBalance() - amount);
        group.setUpdatedAt(LocalDateTime.now());
        admin.setTokenBalance(admin.getTokenBalance() + amount);
        userAccountRepository.save(admin);
        ClassGroup saved = classGroupRepository.save(group);

        // 落账本
        transferRecordRepository.save(TransferRecord.builder()
                .type(TransferRecord.Type.RECYCLE_IN)
                .classId(classId)
                .userId(operator.getId())
                .username(admin.getUsername())
                .amount(amount)
                .note("从班级「" + group.getName() + "」回收")
                .operatorId(operator.getId())
                .build());
        log.info("Admin {} recycled {} tokens from class {}", operator.getId(), amount, classId);
        return saved;
    }

    /**
     * 删除班级（需先清空学生；剩余余额自动回收给创建者）
     */
    @Transactional
    public void deleteClass(Long classId, UserAccount operator) {
        ClassGroup group = requireClassAccess(classId, operator);
        List<ClassStudent> students = classStudentRepository.findByClassId(classId);
        if (!students.isEmpty()) {
            throw new BusinessException("CLASS_NOT_EMPTY",
                    "班级仍有 " + students.size() + " 名学生，请先移出全部学生再删除");
        }
        // 剩余余额回收给操作者
        if (group.getTokenBalance() > 0) {
            UserAccount admin = userAccountRepository.findById(operator.getId())
                    .orElseThrow(() -> new BusinessException("NOT_FOUND", "管理员不存在"));
            admin.setTokenBalance(admin.getTokenBalance() + group.getTokenBalance());
            userAccountRepository.save(admin);
            transferRecordRepository.save(TransferRecord.builder()
                    .type(TransferRecord.Type.RECYCLE_IN)
                    .classId(classId)
                    .userId(operator.getId())
                    .username(admin.getUsername())
                    .amount(group.getTokenBalance())
                    .note("删除班级「" + group.getName() + "」，余额自动回收")
                    .operatorId(operator.getId())
                    .build());
        }
        classGroupRepository.delete(group);
        log.info("Class {} deleted by admin {}", classId, operator.getId());
    }

    // ==================== 学生管理 ====================

    @Transactional
    public void addStudent(Long classId, Long studentId, UserAccount operator) {
        ClassGroup group = requireClassAccess(classId, operator);
        UserAccount student = userAccountRepository.findById(studentId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "学生不存在"));
        if (student.getRole() != UserAccount.Role.STUDENT) {
            throw new BusinessException("INVALID_ROLE", "只能添加学生角色");
        }
        if (classStudentRepository.existsByClassIdAndStudentId(classId, studentId)) {
            throw new BusinessException("DUPLICATE", "该学生已在班级中");
        }
        // 一生一班：学生已在其他班级则拒绝
        classStudentRepository.findByStudentId(studentId).stream().findFirst().ifPresent(existing -> {
            String otherClassName = classGroupRepository.findById(existing.getClassId())
                    .map(ClassGroup::getName).orElse("未知班级");
            throw new BusinessException("ALREADY_IN_CLASS",
                    "学生已属于班级「" + otherClassName + "」，一生一班规则下不可重复加入（请先从原班级移出）");
        });
        ClassStudent cs = ClassStudent.builder()
                .classId(classId)
                .studentId(studentId)
                .studentName(student.getUsername())
                .build();
        classStudentRepository.save(cs);
        log.info("Student {} added to class {}", studentId, classId);
    }

    /**
     * 从班级移除学生（TCH-04）
     *
     * @param recycleBalance 是否把学生当前剩余积分回收进班级余额（默认不回收，避免误扣个人积分）
     * @return 实际回收的积分数量
     */
    @Transactional
    public long removeStudent(Long classId, Long studentId, boolean recycleBalance, UserAccount operator) {
        ClassGroup group = requireClassAccess(classId, operator);
        if (!classStudentRepository.existsByClassIdAndStudentId(classId, studentId)) {
            throw new BusinessException("NOT_FOUND", "该学生不在本班");
        }
        UserAccount student = userAccountRepository.findById(studentId).orElse(null);
        long recycled = 0L;
        if (recycleBalance && student != null && student.getTokenBalance() != null && student.getTokenBalance() > 0) {
            recycled = student.getTokenBalance();
            student.setTokenBalance(0L);
            userAccountRepository.save(student);
            long classBalance = group.getTokenBalance() == null ? 0L : group.getTokenBalance();
            group.setTokenBalance(classBalance + recycled);
            group.setUpdatedAt(java.time.LocalDateTime.now());
            classGroupRepository.save(group);
            transferRecordRepository.save(TransferRecord.builder()
                    .type(TransferRecord.Type.TEMP_TOKEN_RECYCLE)
                    .classId(classId)
                    .userId(studentId)
                    .username(student.getUsername())
                    .amount(recycled)
                    .note("学生移出班级时回收剩余积分")
                    .operatorId(operator.getId())
                    .build());
        }
        classStudentRepository.deleteByClassIdAndStudentId(classId, studentId);
        log.info("Student {} removed from class {} by {} (recycled={})",
                studentId, classId, operator.getId(), recycled);
        return recycled;
    }

    /**
     * 可加入班级的学生范围（ACC-08）：管理员 = 全部学生；
     * 教师 = 自己班级的学生 + 尚未分班的学生（后者才能被新加入）。
     */
    @Transactional(readOnly = true)
    public List<UserAccount> getSelectableStudents(UserAccount operator) {
        if (operator.getRole() == UserAccount.Role.ADMIN) {
            return userAccountRepository.findByRole(UserAccount.Role.STUDENT);
        }
        List<UserAccount> all = userAccountRepository.findByRole(UserAccount.Role.STUDENT);
        return all.stream().filter(stu -> {
            List<ClassStudent> memberships = classStudentRepository.findByStudentId(stu.getId());
            if (memberships.isEmpty()) {
                return true;
            }
            return memberships.stream().anyMatch(cs -> {
                ClassGroup g = classGroupRepository.findById(cs.getClassId()).orElse(null);
                return g != null && operator.getId().equals(g.getCreatedBy());
            });
        }).toList();
    }

    /**
     * 教师给单个学生加减分（TCH-05）：仅限自己班级学生，管理员不限
     */
    @Transactional
    public UserAccount adjustStudentBalance(Long studentId, Long amount, String mode, String note, UserAccount operator) {
        UserAccount student = userAccountRepository.findById(studentId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "学生不存在"));
        if (student.getRole() != UserAccount.Role.STUDENT) {
            throw new BusinessException("INVALID_ROLE", "只能调整学生积分");
        }
        if (operator.getRole() != UserAccount.Role.ADMIN) {
            boolean inMyClass = classStudentRepository.findByStudentId(studentId).stream().anyMatch(cs -> {
                ClassGroup g = classGroupRepository.findById(cs.getClassId()).orElse(null);
                return g != null && operator.getId().equals(g.getCreatedBy());
            });
            if (!inMyClass) {
                throw new BusinessException("FORBIDDEN", "只能调整自己班级学生的积分");
            }
        }
        String finalNote = note != null && !note.isBlank() ? note.trim() : "教师调整积分";
        return accountService.adjustBalance(studentId, amount, mode, finalNote, operator);
    }

    @Transactional(readOnly = true)
    public List<ClassStudent> getClassStudents(Long classId, UserAccount operator) {
        requireClassAccess(classId, operator);
        return classStudentRepository.findByClassId(classId);
    }

    // ==================== 班级监控统计 ====================

    /**
     * 班级监控统计（口径：TokenRecord 按 classId 归属过滤；任务按班级学生过滤）
     */
    @Transactional(readOnly = true)
    public ClassStats getClassStats(Long classId, UserAccount operator) {
        requireClassAccess(classId, operator);
        ClassGroup group = classGroupRepository.findById(classId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "班级不存在"));
        List<ClassStudent> students = classStudentRepository.findByClassId(classId);
        List<Long> studentIds = students.stream().map(ClassStudent::getStudentId).toList();
        List<UserAccount> accounts = userAccountRepository.findAllById(studentIds);

        long totalStudentBalance = accounts.stream().mapToLong(UserAccount::getTokenBalance).sum();
        long activeTempTokens = 0L;
        // 统计活跃临时 Token
        for (Long sid : studentIds) {
            List<TempToken> tempTokens = tempTokenRepository.findByUserIdAndStatus(sid, TempToken.Status.ACTIVE);
            activeTempTokens += tempTokens.stream().mapToLong(t -> t.getAmount() - t.getUsedAmount()).sum();
        }

        // ---- Token 消耗统计（班级口径：按 classId 过滤，内存聚合）----
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime todayStart = now.toLocalDate().atStartOfDay();
        List<TokenRecord> classRecords = tokenRecordRepository.findByClassIdAndOccurredAtBetween(
                classId, LocalDate.now().minusDays(13).atStartOfDay(), now.plusSeconds(1));
        long todayConsumed = classRecords.stream()
                .filter(r -> !r.getOccurredAt().isBefore(todayStart))
                .mapToLong(TokenRecord::getTokenCount).sum();
        long recentConsumed = classRecords.stream()
                .mapToLong(TokenRecord::getTokenCount).sum();

        // 最近 14 天每日消耗（含今日）
        Map<LocalDate, Long> dailyMap = new LinkedHashMap<>();
        for (int i = 13; i >= 0; i--) {
            dailyMap.put(LocalDate.now().minusDays(i), 0L);
        }
        for (TokenRecord r : classRecords) {
            LocalDate day = r.getOccurredAt().toLocalDate();
            if (dailyMap.containsKey(day)) {
                dailyMap.merge(day, (long) r.getTokenCount(), Long::sum);
            }
        }
        List<DailyConsumption> dailyTrend = dailyMap.entrySet().stream()
                .map(e -> new DailyConsumption(e.getKey().toString(), e.getValue()))
                .toList();

        // 按场景聚合消耗
        Map<String, long[]> sceneMap = new LinkedHashMap<>();
        for (TokenRecord r : classRecords) {
            sceneMap.computeIfAbsent(r.getScene(), k -> new long[2])[0] += r.getTokenCount();
            sceneMap.computeIfAbsent(r.getScene(), k -> new long[2])[1] += 1;
        }
        List<SceneConsumption> sceneBreakdown = sceneMap.entrySet().stream()
                .map(e -> new SceneConsumption(e.getKey(), e.getValue()[0], e.getValue()[1]))
                .sorted((a, b) -> Long.compare(b.tokens(), a.tokens()))
                .toList();

        // ---- 学生维度：余额 + 今日/14天消耗 ----
        List<StudentDetail> details = accounts.stream().map(acc -> {
            long studentTempActive = tempTokenRepository.findByUserIdAndStatus(acc.getId(), TempToken.Status.ACTIVE)
                    .stream().mapToLong(t -> t.getAmount() - t.getUsedAmount()).sum();
            List<TokenRecord> stuRecords = tokenRecordRepository
                    .findByUserIdAndOccurredAtBetween(acc.getId(), todayStart, now.plusSeconds(1));
            long stuToday = stuRecords.stream().mapToLong(TokenRecord::getTokenCount).sum();
            long stuRecent = tokenRecordRepository
                    .findByUserIdAndOccurredAtBetween(acc.getId(), LocalDate.now().minusDays(13).atStartOfDay(), now.plusSeconds(1))
                    .stream().mapToLong(TokenRecord::getTokenCount).sum();
            return new StudentDetail(acc.getId(), acc.getUsername(), acc.getTokenBalance(),
                    studentTempActive, stuToday, stuRecent);
        }).toList();

        // ---- 生成任务统计（班级学生发起的任务）----
        List<GenerationJob> jobs = studentIds.isEmpty()
                ? List.of()
                : generationJobRepository.findByUserIdIn(studentIds);
        int jobTotal = jobs.size();
        long jobSucceeded = jobs.stream().filter(j -> j.getStatus() == JobStatus.SUCCEEDED).count();
        long jobFailed = jobs.stream().filter(j -> j.getStatus() == JobStatus.FAILED).count();
        long jobRunning = jobs.stream().filter(j -> j.getStatus() == JobStatus.RUNNING
                || j.getStatus() == JobStatus.PENDING).count();

        return new ClassStats(
                group.getId(), group.getName(), group.getTokenBalance(),
                students.size(), totalStudentBalance, activeTempTokens, details,
                todayConsumed, recentConsumed, dailyTrend, sceneBreakdown,
                jobTotal, jobSucceeded, jobFailed, jobRunning
        );
    }

    // ==================== 角色范围查询 ====================

    /** 教师自己创建的班级 ID 列表 */
    public List<Long> getOwnClassIds(UserAccount operator) {
        return classGroupRepository.findByCreatedByOrderByCreatedAtDesc(operator.getId())
                .stream().map(ClassGroup::getId).toList();
    }

    /**
     * 资金流水：教师只看自己班级的流水，平台管理员看全局
     */
    @Transactional(readOnly = true)
    public List<TransferRecord> getTransfers(Long classId, UserAccount operator) {
        if (classId != null) {
            requireClassAccess(classId, operator);
            return transferRecordRepository.findByClassIdOrderByCreatedAtDesc(classId);
        }
        if (operator.getRole() == UserAccount.Role.ADMIN) {
            return transferRecordRepository.findAllByOrderByCreatedAtDesc();
        }
        List<Long> ownClassIds = getOwnClassIds(operator);
        return ownClassIds.isEmpty()
                ? List.of()
                : transferRecordRepository.findByClassIdInOrderByCreatedAtDesc(ownClassIds);
    }

    /**
     * 我的学生：教师返回自己班级内的学生（去重），平台管理员返回全部学生
     */
    @Transactional(readOnly = true)
    public List<UserAccount> getMyStudents(UserAccount operator) {
        if (operator.getRole() == UserAccount.Role.ADMIN) {
            return userAccountRepository.findByRole(UserAccount.Role.STUDENT);
        }
        List<Long> ownClassIds = getOwnClassIds(operator);
        if (ownClassIds.isEmpty()) {
            return List.of();
        }
        List<Long> studentIds = classStudentRepository.findByClassIdIn(ownClassIds)
                .stream().map(ClassStudent::getStudentId).distinct().toList();
        return userAccountRepository.findAllById(studentIds);
    }

    // ==================== DTO ====================

    public record ClassStats(Long classId, String className, Long classBalance,
                             int studentCount, Long totalStudentBalance,
                             Long activeTempTokens, List<StudentDetail> students,
                             Long todayConsumed, Long totalConsumed,
                             List<DailyConsumption> dailyTrend,
                             List<SceneConsumption> sceneBreakdown,
                             int jobTotal, long jobSucceeded, long jobFailed, long jobRunning) {}

    public record StudentDetail(Long userId, String username, Long balance, Long activeTempToken,
                                Long todayConsumed, Long recentConsumed) {}

    public record DailyConsumption(String date, Long tokens) {}

    public record SceneConsumption(String scene, Long tokens, Long count) {}
}