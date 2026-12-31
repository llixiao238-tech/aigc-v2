package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ProjectFolderRepository extends JpaRepository<ProjectFolder, Long> {

    List<ProjectFolder> findByOwnerIdAndDeletedAtIsNullOrderByUpdatedAtDescCreatedAtDesc(Long ownerId);

    List<ProjectFolder> findByOwnerIdAndDeletedAtIsNullAndNameContainingIgnoreCaseOrderByUpdatedAtDescCreatedAtDesc(
            Long ownerId, String name);

    List<ProjectFolder> findByOwnerIdAndDeletedAtIsNotNullOrderByDeletedAtDesc(Long ownerId);

    List<ProjectFolder> findByOwnerId(Long ownerId);
}
