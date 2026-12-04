package com.dreamspex.prescription;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface LensCategoryRepository extends JpaRepository<LensCategory, String> {
    List<LensCategory> findAllByOrderByDisplayOrderAscNameAsc();
    List<LensCategory> findByActiveTrueOrderByDisplayOrderAscNameAsc();
    Optional<LensCategory> findByNameIgnoreCase(String name);
}
