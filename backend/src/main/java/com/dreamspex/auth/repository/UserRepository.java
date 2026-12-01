package com.dreamspex.auth.repository;


import com.dreamspex.auth.entity.User;
import com.dreamspex.auth.entity.CustomerProfile;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserRepository extends JpaRepository<User, String> {
    Optional<User> findByEmailIgnoreCaseAndDeletedAtIsNull(String email);
    boolean existsByEmailIgnoreCase(String email);
    Optional<User> findByPhone(String phone);
    Optional<User> findByPhoneAndDeletedAtIsNull(String phone);
    Page<User> findByDeletedAtIsNullAndRoles_Code(String code, Pageable pageable);
    Page<User> findByDeletedAtIsNullAndRoles_CodeAndDisplayNameContainingIgnoreCase(String code, String name, Pageable pageable);
    @Query("""
        select distinct u from User u join u.roles r
        where u.deletedAt is null and r.code = :role
          and (lower(u.displayName) like lower(concat('%', :query, '%'))
            or lower(coalesce(u.email, '')) like lower(concat('%', :query, '%'))
            or lower(coalesce(u.phone, '')) like lower(concat('%', :query, '%')))
        """)
    Page<User> searchByRoleAndContact(@Param("role") String role, @Param("query") String query, Pageable pageable);
    @Query("""
        select distinct u from User u join u.roles r left join CustomerProfile p on p.user = u
        where u.deletedAt is null and r.code = 'CUSTOMER'
          and (:query is null or :query = ''
            or lower(u.displayName) like lower(concat('%', :query, '%'))
            or lower(coalesce(u.email, '')) like lower(concat('%', :query, '%'))
            or lower(coalesce(u.phone, '')) like lower(concat('%', :query, '%')))
          and (:status is null or u.status = :status)
          and (:fromDate is null or u.createdAt >= :fromDate)
          and (:toDate is null or u.createdAt < :toDate)
        """)
    Page<User> searchAdminCustomers(@Param("query") String query, @Param("status") String status,
                                    @Param("fromDate") Instant fromDate, @Param("toDate") Instant toDate,
                                    Pageable pageable);
    @Query("""
        select distinct u from User u join u.roles r join CustomerProfile p on p.user = u
        where u.deletedAt is null and r.code = 'CUSTOMER' and u.status = 'ACTIVE'
          and u.phoneVerifiedAt is not null and u.phone is not null and length(u.phone) = 13
          and u.phone like '+91%' and p.promotionalSmsOptIn = true
          and (:query is null or :query = ''
            or lower(u.displayName) like lower(concat('%', :query, '%'))
            or lower(coalesce(u.email, '')) like lower(concat('%', :query, '%'))
            or lower(coalesce(u.phone, '')) like lower(concat('%', :query, '%')))
          and (:fromDate is null or u.createdAt >= :fromDate)
          and (:toDate is null or u.createdAt < :toDate)
        """)
    List<User> findEligiblePromotionalSmsCustomers(@Param("query") String query,
                                                    @Param("fromDate") Instant fromDate,
                                                    @Param("toDate") Instant toDate,
                                                    Pageable pageable);
    @Query("""
        select distinct u from User u join u.roles r join CustomerProfile p on p.user = u
        where u.id in :ids and u.deletedAt is null and r.code = 'CUSTOMER' and u.status = 'ACTIVE'
          and u.phoneVerifiedAt is not null and u.phone is not null and length(u.phone) = 13
          and u.phone like '+91%' and p.promotionalSmsOptIn = true
        """)
    List<User> findEligiblePromotionalSmsCustomersByIdIn(@Param("ids") Collection<String> ids);
    long countByDeletedAtIsNullAndRoles_Code(String code);
    long countByDeletedAtIsNullAndRoles_CodeAndPhoneIsNotNull(String code);
    long countByStatusAndDeletedAtIsNullAndRoles_Code(String status, String code);
    long countByStatusAndDeletedAtIsNull(String status);
}
