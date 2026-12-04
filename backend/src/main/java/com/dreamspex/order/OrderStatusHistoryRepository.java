package com.dreamspex.order;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.Collection;
import java.util.List;
public interface OrderStatusHistoryRepository extends JpaRepository<OrderStatusHistory,String>{
 @Query("select history from OrderStatusHistory history where history.order.id in :orderIds order by history.createdAt asc")
 List<OrderStatusHistory> findAllForOrders(@Param("orderIds") Collection<String> orderIds);
}
