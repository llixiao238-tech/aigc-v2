package com.aigc.platform.account;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface UserAccountRepository extends JpaRepository<UserAccount, Long> {

    Optional<UserAccount> findByUsername(String username);

    List<UserAccount> findByRole(UserAccount.Role role);

    /** ADM-03：按用户名模糊搜索（账号管理） */
    List<UserAccount> findByUsernameContainingIgnoreCaseOrderByRoleAscUsernameAsc(String keyword);

    /**
     * 获取第一个账户（原型阶段单用户）
     */
    default Optional<UserAccount> findSingle() {
        var all = findAll();
        return all.isEmpty() ? Optional.empty() : Optional.of(all.get(0));
    }
}
