package com.aigc.platform.account;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;

/**
 * 积分审批控制器（管理后台域）
 * 教师只能审批自己班级学生的申请，平台管理员可审批全部申请
 */
@RestController
@RequestMapping("/api/admin/token-requests")
@RequiredArgsConstructor
public class ApprovalController {

    private final AccountService accountService;
    private final RoleGuard roleGuard;

    /**
     * 查看待审批列表
     */
    @GetMapping("/pending")
    public List<TokenRequest> getPendingRequests(HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return accountService.getPendingRequests(operator);
    }

    /**
     * 查询所有申请记录
     */
    @GetMapping("/all")
    public List<TokenRequest> getAllRequests(HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return accountService.getAllRequests(operator);
    }

    /**
     * 批准申请
     */
    @PostMapping("/{id}/approve")
    public TokenRequest approveRequest(@PathVariable Long id, @RequestBody ApproveRequest body,
                                       HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return accountService.approveRequest(id, body.getGrantedAmount(), body.getReviewComment(), operator);
    }

    /**
     * 拒绝申请
     */
    @PostMapping("/{id}/reject")
    public TokenRequest rejectRequest(@PathVariable Long id, @RequestBody RejectRequest body,
                                      HttpServletRequest request) {
        UserAccount operator = roleGuard.requireStaff(request);
        return accountService.rejectRequest(id, body.getReviewComment(), operator);
    }

    // --- DTO ---

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ApproveRequest {
        private Long grantedAmount;
        private String reviewComment;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RejectRequest {
        private String reviewComment;
    }
}
