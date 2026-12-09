package com.dreamspex.catalog.repository;


import com.dreamspex.catalog.entity.ProductVariant;
import org.springframework.data.jpa.repository.JpaRepository;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;
import java.util.Collection;

public interface ProductVariantRepository extends JpaRepository<ProductVariant, String> {
    List<ProductVariant> findAllBySkuIn(Collection<String> skus);
    long countByQuantityLessThanEqualAndStatus(int quantity, String status);
    Optional<ProductVariant> findBySku(String sku);
    List<ProductVariant> findByProductIdAndStatusOrderBySku(String productId, String status);
    Optional<ProductVariant> findByIdAndStatus(String id, String status);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ProductVariant> findWithLockByIdAndStatus(String id, String status);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select v from ProductVariant v where v.id = :id")
    Optional<ProductVariant> findWithLockById(@Param("id") String id);
}
