package com.aigc.platform.account;

import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;

/**
 * 班级管理控制器
 * 教师管理自己创建的班级，平台管理员可管理全部班级（鉴权由 AuthInterceptor + RoleGuard 完成）
 */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class ClassGroupController {

    private final ClassGroupService classGroupService;
    private final RoleGuard roleGuard;
    private final UserAccountRepository userAccountRepository;

    @PostMapping("/classes")
    public ClassGroup createClass(@RequestBody Map<String, String> body, HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return classGroupService.createClass(body.get("name"), operator.getId());
    }

    @GetMapping("/classes")
    public List<ClassGroup> getClasses(HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return classGroupService.listClasses(operator);
    }

    @GetMapping("/classes/{classId}")
    public ClassGroup getClass(@PathVariable Long classId, HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return classGroupService.getClassById(classId, operator);
    }

    /**
     * 可选学生（ACC-08）：管理员 = 全部学生；教师 = 自己班级学生 + 未分班学生
     */
    @GetMapping("/students/all")
    public List<UserAccount> getAllStudents(HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return classGroupService.getSelectableStudents(operator);
    }

    /**
     * 教师给单个学生加减分（TCH-05）
     */
    @PostMapping("/students/{studentId}/tokens")
    public UserAccount adjustStudentBalance(@PathVariable Long studentId,
                                            @RequestBody AdjustStudentTokensRequest body,
                                            HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return classGroupService.adjustStudentBalance(
                studentId, body.getAmount(), body.getMode(), body.getNote(), operator);
    }

    /**
     * 我的学生：教师 = 自己班级的学生；平台管理员 = 全部学生（总览统计用）
     */
    @GetMapping("/students/mine")
    public List<UserAccount> getMyStudents(HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return classGroupService.getMyStudents(operator);
    }

    /**
     * 老师划拨 Token 到班级
     */
    @PostMapping("/classes/{classId}/transfer")
    public ClassGroup transferToClass(@PathVariable Long classId, @RequestBody TransferRequest body,
                                       HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return classGroupService.transferToClass(classId, body.getAmount(), operator);
    }

    /**
     * 班级改名
     */
    @PutMapping("/classes/{classId}")
    public ClassGroup renameClass(@PathVariable Long classId, @RequestBody Map<String, String> body,
                                   HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return classGroupService.renameClass(classId, body.get("name"), operator);
    }

    /**
     * 回收班级余额到管理员
     */
    @PostMapping("/classes/{classId}/recycle")
    public ClassGroup recycleFromClass(@PathVariable Long classId, @RequestBody TransferRequest body,
                                        HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return classGroupService.recycleFromClass(classId, body.getAmount(), operator);
    }

    /**
     * 删除班级（需先清空学生，余额自动回收）
     */
    @DeleteMapping("/classes/{classId}")
    public Map<String, Object> deleteClass(@PathVariable Long classId, HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        classGroupService.deleteClass(classId, operator);
        return Map.of("success", true);
    }

    /**
     * 资金流水（教师仅自己班级，平台管理员全局或按班级）
     */
    @GetMapping(value = {"/transfers", "/classes/{classId}/transfers"})
    public List<TransferRecord> getTransfers(@PathVariable(required = false) Long classId,
                                              HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return classGroupService.getTransfers(classId, operator);
    }

    /**
     * 添加学生到班级
     */
    @PostMapping("/classes/{classId}/students")
    public Map<String, Object> addStudent(@PathVariable Long classId, @RequestBody Map<String, Long> body,
                                           HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        classGroupService.addStudent(classId, body.get("studentId"), operator);
        return Map.of("success", true);
    }

    /**
     * 从班级移除学生
     */
    @DeleteMapping("/classes/{classId}/students/{studentId}")
    public Map<String, Object> removeStudent(@PathVariable Long classId, @PathVariable Long studentId,
                                              @RequestParam(defaultValue = "false") boolean recycleBalance,
                                              HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        long recycled = classGroupService.removeStudent(classId, studentId, recycleBalance, operator);
        return Map.of("success", true, "recycled", recycled);
    }

    /**
     * 获取班级学生列表
     */
    @GetMapping("/classes/{classId}/students")
    public List<ClassStudent> getClassStudents(@PathVariable Long classId, HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return classGroupService.getClassStudents(classId, operator);
    }

    /**
     * 班级监控统计
     */
    @GetMapping("/classes/{classId}/stats")
    public ClassGroupService.ClassStats getClassStats(@PathVariable Long classId, HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return classGroupService.getClassStats(classId, operator);
    }

    @Data
    public static class TransferRequest {
        private Long amount;
    }

    @Data
    public static class AdjustStudentTokensRequest {
        private Long amount;
        /** ADD 增加 / SUBTRACT 扣减 / SET 设为 */
        private String mode;
        private String note;
    }
}
