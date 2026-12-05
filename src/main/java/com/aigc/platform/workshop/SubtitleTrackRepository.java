package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface SubtitleTrackRepository extends JpaRepository<SubtitleTrack, Long> {

    List<SubtitleTrack> findByEpisodeIdOrderByVersionDesc(Long episodeId);

    Optional<SubtitleTrack> findFirstByEpisodeIdOrderByVersionDesc(Long episodeId);
}
