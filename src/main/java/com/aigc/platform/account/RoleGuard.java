package com.aigc.platform.account;

import com.aigc.platform.shared.common.BusinessException;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * 角色校验组件
 * 统一各控制器的权限检查口径：requireStaff = 教师/管理员，requireAdmin = 仅平台管理员
 */
@Component
@RequiredArgsConstructor
public class RoleGuard {

    private final AccountService accountService;

    /** 要求教师或平台管理员，返回操作者账户 */
    public UserAccount requireStaff(HttpServletRequest request) {
        UserAccount account = current(request);
        UserAccount.Role role = account.getRole();
        if (role != UserAccount.Role.TEACHER && role != UserAccount.Role.ADMIN) {
            throw new BusinessException("FORBIDDEN", "需要教师或管理员权限");
        }
        return account;
    }

    /** 要求平台管理员，返回操作者账户 */
    public UserAccount requireAdmin(HttpServletRequest request) {
        UserAccount account = current(request);
        if (account.getRole() != UserAccount.Role.ADMIN) {
            throw new BusinessException("FORBIDDEN", "需要管理员权限");
        }
        return account;
    }

    private UserAccount current(HttpServletRequest request) {
        Long userId = (Long) request.getAttribute("userId");
        return accountService.getById(userId);
    }
}
