package com.dreamspex.shopping;
import com.dreamspex.auth.entity.User;
import com.dreamspex.catalog.dto.CatalogDtos;
import com.dreamspex.catalog.entity.Product;
import com.dreamspex.catalog.entity.ProductVariant;
import com.dreamspex.catalog.repository.ProductVariantRepository;
import com.dreamspex.shopping.entity.Cart;
import com.dreamspex.shopping.entity.CartItem;
import com.dreamspex.shopping.repository.CartItemRepository;
import com.dreamspex.shopping.repository.CartRepository;
import com.dreamspex.shopping.repository.WishlistRepository;
import com.dreamspex.shopping.service.ShoppingService;
import com.dreamspex.common.ApiException;
import com.dreamspex.security.CurrentUser;
import com.dreamspex.prescription.LensOptionRepository;
import com.dreamspex.prescription.LensOption;
import com.dreamspex.prescription.LensCategory;
import com.dreamspex.prescription.Prescription;
import com.dreamspex.prescription.PrescriptionRepository;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import java.util.Optional;
import java.util.List;
import java.math.BigDecimal;
import static com.dreamspex.catalog.dto.CatalogDtos.*;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ShoppingServiceTest {
    @Mock CurrentUser current;
    @Mock CartRepository carts;
    @Mock CartItemRepository items;
    @Mock WishlistRepository wishlists;
    @Mock ProductVariantRepository variants;
    @Mock PrescriptionRepository prescriptions;
    @Mock LensOptionRepository lensOptions;

    @Test
    void addingBeyondAvailableStockIsRejected() {
        User user = new User();
        Product product = new Product();
        product.setStatus("PUBLISHED");
        product.setBasePrice(java.math.BigDecimal.TEN);
        ProductVariant variant = new ProductVariant();
        variant.setProduct(product);
        variant.setQuantity(1);
        when(current.require(any())).thenReturn(user);
        when(carts.findByUserIdAndStatus(any(), eq("ACTIVE"))).thenReturn(Optional.empty());
        when(carts.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        when(variants.findByIdAndStatus(any(), eq("ACTIVE"))).thenReturn(Optional.of(variant));

        ShoppingService service = new ShoppingService(current, carts, items, wishlists, variants, prescriptions, lensOptions);
        ApiException error = assertThrows(ApiException.class,
                () -> service.add(new UsernamePasswordAuthenticationToken("u", null), new CartItemRequest("v", 2, null, null)));

        assertEquals("INSUFFICIENT_STOCK", error.code());
    }

    @Test
    void activeVariantForPublishedProductCanBeAdded() {
        User user = new User();
        Product product = new Product();
        product.setStatus("PUBLISHED");
        product.setBasePrice(java.math.BigDecimal.TEN);
        ProductVariant variant = new ProductVariant();
        variant.setProduct(product);
        variant.setQuantity(10);
        variant.setReservedQuantity(0);
        when(current.require(any())).thenReturn(user);
        when(carts.findByUserIdAndStatus(any(), eq("ACTIVE"))).thenReturn(Optional.empty());
        when(carts.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        when(variants.findByIdAndStatus("80a7b010-4f15-452c-9c75-26127fda9cd3", "ACTIVE"))
                .thenReturn(Optional.of(variant));
        when(items.findByCartIdAndVariantId(any(), any())).thenReturn(Optional.empty());
        when(items.save(any())).thenAnswer(invocation -> invocation.getArgument(0));

        ShoppingService service = new ShoppingService(current, carts, items, wishlists, variants, prescriptions, lensOptions);
        CartResponse response = service.add(new UsernamePasswordAuthenticationToken("u", null),
                new CartItemRequest("80a7b010-4f15-452c-9c75-26127fda9cd3", 1, null, null));

        assertEquals(java.math.BigDecimal.TEN, response.subtotal());
        verify(items).save(any(CartItem.class));
    }

    @Test
    void zeroPowerCartRequiresAChildCategoryWhenOneIsConfigured() {
        User user = new User();
        Product product = new Product();
        product.setStatus("PUBLISHED");
        product.setBasePrice(BigDecimal.TEN);
        ProductVariant variant = new ProductVariant();
        variant.setProduct(product);
        variant.setQuantity(10);
        Cart cart = new Cart();
        cart.setUser(user);
        LensCategory category = new LensCategory();
        category.setActive(true);
        category.setRequiresPrescription(false);
        LensOption type = new LensOption();
        type.setCode("ZERO_POWER_SINGLE_VISION");
        type.setCategory("TYPE");
        type.setAvailable(true);
        type.setAdditionalCost(BigDecimal.ZERO);
        type.setLensCategory(category);
        LensOption child = new LensOption();
        child.setCode("ZERO_POWER_STANDARD");
        child.setCategory("MODEL");
        child.setAvailable(true);
        child.setAdditionalCost(BigDecimal.ZERO);
        child.setParent(type);
        when(current.require(any())).thenReturn(user);
        when(carts.findByUserIdAndStatus(user.getId(), "ACTIVE")).thenReturn(Optional.empty());
        when(carts.save(any())).thenReturn(cart);
        when(variants.findByIdAndStatus("variant", "ACTIVE")).thenReturn(Optional.of(variant));
        when(items.findByCartIdAndVariantId(any(), any())).thenReturn(Optional.empty());
        when(lensOptions.findByCode("ZERO_POWER_SINGLE_VISION")).thenReturn(Optional.of(type));
        when(lensOptions.findAllByOrderByCategoryAscDisplayOrderAscNameAsc()).thenReturn(List.of(type, child));
        ShoppingService service = new ShoppingService(current, carts, items, wishlists, variants, prescriptions, lensOptions);

        ApiException error = assertThrows(ApiException.class, () -> service.add(
                new UsernamePasswordAuthenticationToken("u", null),
                new CartItemRequest("variant", 1, null, List.of("ZERO_POWER_SINGLE_VISION"))));

        assertEquals("LENS_CHILD_CATEGORY_REQUIRED", error.code());
        verify(items, never()).save(any(CartItem.class));
    }

    @Test
    void addingDifferentPrescriptionDoesNotOverwriteExistingCartConfiguration() {
        User user = new User();
        Product product = new Product();
        product.setStatus("PUBLISHED");
        product.setBasePrice(java.math.BigDecimal.TEN);
        ProductVariant variant = new ProductVariant();
        variant.setProduct(product);
        variant.setQuantity(10);
        variant.setReservedQuantity(0);
        Cart cart = new Cart();
        cart.setUser(user);
        CartItem existing = new CartItem();
        Prescription previous = new Prescription();
        previous.setSelectedLensCodes("SINGLE_VISION");
        existing.setPrescription(previous);
        existing.setSelectedLensCodes("SINGLE_VISION");
        when(current.require(any())).thenReturn(user);
        when(carts.findByUserIdAndStatus(any(), eq("ACTIVE"))).thenReturn(Optional.of(cart));
        when(variants.findByIdAndStatus("variant", "ACTIVE")).thenReturn(Optional.of(variant));
        when(items.findByCartIdAndVariantId(cart.getId(), variant.getId())).thenReturn(Optional.of(existing));

        ShoppingService service = new ShoppingService(current, carts, items, wishlists, variants, prescriptions, lensOptions);
        ApiException error = assertThrows(ApiException.class, () -> service.add(
                new UsernamePasswordAuthenticationToken("u", null),
                new CartItemRequest("variant", 1, "another-prescription", java.util.List.of("SINGLE_VISION"))));

        assertEquals("CART_ITEM_CONFIGURATION_CONFLICT", error.code());
        verify(items, never()).save(any(CartItem.class));
    }

    @Test
    void configuredCartUsesCurrentServerLensPrice() {
        User user = new User();
        Product product = new Product();
        product.setStatus("PUBLISHED");
        product.setBasePrice(new BigDecimal("1000.00"));
        ProductVariant variant = new ProductVariant();
        variant.setProduct(product);
        variant.setAdditionalPrice(new BigDecimal("50.00"));
        variant.setQuantity(10);
        Prescription prescription = new Prescription();
        prescription.setUser(user);
        prescription.setProduct(product);
        prescription.setCustomerConfirmed(true);
        prescription.setSelectedLensCodes("SINGLE_VISION,SINGLE_VISION_MODEL");
        LensCategory prescriptionCategory = new LensCategory();
        prescriptionCategory.setActive(true);
        prescriptionCategory.setRequiresPrescription(true);
        prescription.setLensCategory(prescriptionCategory);
        LensOption option = new LensOption();
        option.setCode("SINGLE_VISION");
        option.setCategory("TYPE");
        option.setAvailable(true);
        option.setAdditionalCost(BigDecimal.ZERO);
        option.setLensCategory(prescriptionCategory);
        LensOption model = new LensOption();
        model.setCode("SINGLE_VISION_MODEL");
        model.setCategory("MODEL");
        model.setParent(option);
        model.setAvailable(true);
        model.setAdditionalCost(new BigDecimal("275.00"));
        Cart cart = new Cart();
        cart.setUser(user);
        when(current.require(any())).thenReturn(user);
        when(carts.findByUserIdAndStatus(user.getId(), "ACTIVE")).thenReturn(Optional.empty());
        when(carts.save(any())).thenReturn(cart);
        when(variants.findByIdAndStatus("variant", "ACTIVE")).thenReturn(Optional.of(variant));
        when(prescriptions.findByIdAndUserId("prescription", user.getId())).thenReturn(Optional.of(prescription));
        when(lensOptions.findByCode("SINGLE_VISION")).thenReturn(Optional.of(option));
        when(lensOptions.findByCode("SINGLE_VISION_MODEL")).thenReturn(Optional.of(model));
        when(items.findByCartIdAndVariantId(any(), any())).thenReturn(Optional.empty());
        when(items.save(any())).thenAnswer(invocation -> invocation.getArgument(0));

        ShoppingService service = new ShoppingService(current, carts, items, wishlists, variants, prescriptions, lensOptions);
        CartResponse response = service.add(new UsernamePasswordAuthenticationToken("u", null),
                new CartItemRequest("variant", 1, "prescription",
                        java.util.List.of("SINGLE_VISION", "SINGLE_VISION_MODEL")));

        assertEquals(new BigDecimal("1325.00"), response.items().getFirst().unitPrice());
        assertEquals(new BigDecimal("275.00"), response.items().getFirst().lensAdditionalPrice());
    }

    @Test
    void buyNowReplacesAnExistingVariantConfigurationWithoutDuplicatingTheCartItem() {
        User user = new User();
        Product product = new Product();
        product.setStatus("PUBLISHED");
        product.setBasePrice(new BigDecimal("1000.00"));
        ProductVariant variant = new ProductVariant();
        variant.setProduct(product);
        variant.setColor("Black");
        variant.setSize("Medium");
        variant.setAdditionalPrice(new BigDecimal("50.00"));
        variant.setQuantity(10);
        Cart cart = new Cart();
        cart.setUser(user);
        CartItem existing = new CartItem();
        existing.setCart(cart);
        existing.setVariant(variant);
        existing.setQuantity(1);
        existing.setPrescription(new Prescription());
        existing.setSelectedLensCodes("SINGLE_VISION,SINGLE_VISION_MODEL");
        existing.setLensAdditionalPrice(new BigDecimal("200.00"));
        cart.getItems().add(existing);
        LensOption singleVision = new LensOption();
        singleVision.setCode("SINGLE_VISION");
        singleVision.setName("Single Vision");
        singleVision.setCategory("TYPE");
        singleVision.setAvailable(true);
        singleVision.setAdditionalCost(BigDecimal.ZERO);
        LensCategory zeroPowerCategory = new LensCategory();
        zeroPowerCategory.setActive(true);
        zeroPowerCategory.setRequiresPrescription(false);
        singleVision.setLensCategory(zeroPowerCategory);
        LensOption model = new LensOption();
        model.setCode("SINGLE_VISION_MODEL");
        model.setName("Standard Single Vision");
        model.setCategory("MODEL");
        model.setParent(singleVision);
        model.setAvailable(true);
        model.setAdditionalCost(new BigDecimal("275.00"));
        when(current.require(any())).thenReturn(user);
        when(carts.findByUserIdAndStatus(user.getId(), "ACTIVE")).thenReturn(Optional.of(cart));
        when(variants.findByIdAndStatus("variant", "ACTIVE")).thenReturn(Optional.of(variant));
        when(items.findByCartIdAndVariantId(cart.getId(), variant.getId())).thenReturn(Optional.of(existing));
        when(lensOptions.findByCode("SINGLE_VISION")).thenReturn(Optional.of(singleVision));
        when(lensOptions.findByCode("SINGLE_VISION_MODEL")).thenReturn(Optional.of(model));
        when(items.save(any())).thenAnswer(invocation -> invocation.getArgument(0));

        ShoppingService service = new ShoppingService(current, carts, items, wishlists, variants, prescriptions, lensOptions);
        CartResponse response = service.add(new UsernamePasswordAuthenticationToken("u", null),
                new CartItemRequest("variant", 2, null,
                        java.util.List.of("SINGLE_VISION", "SINGLE_VISION_MODEL"), null, true));

        assertEquals(1, response.items().size());
        assertEquals(existing.getId(), response.items().getFirst().id());
        assertEquals(2, response.items().getFirst().quantity());
        assertEquals(null, response.items().getFirst().prescriptionId());
        assertEquals(java.util.List.of("SINGLE_VISION", "SINGLE_VISION_MODEL"), response.items().getFirst().selectedLensCodes());
        assertEquals(new BigDecimal("1325.00"), response.items().getFirst().unitPrice());
        assertEquals("Black", response.items().getFirst().variantColor());
        assertEquals("Medium", response.items().getFirst().variantSize());
        assertEquals("Single Vision", response.items().getFirst().selectedLenses().getFirst().name());
    }

    @Test
    void addToCartRejectsPrescriptionNotOwnedByCustomer() {
        User user = new User();
        Product product = new Product();
        product.setStatus("PUBLISHED");
        product.setBasePrice(BigDecimal.TEN);
        ProductVariant variant = new ProductVariant();
        variant.setProduct(product);
        variant.setQuantity(5);
        Cart cart = new Cart();
        cart.setUser(user);
        when(current.require(any())).thenReturn(user);
        when(carts.findByUserIdAndStatus(any(), eq("ACTIVE"))).thenReturn(Optional.empty());
        when(carts.save(any())).thenReturn(cart);
        when(variants.findByIdAndStatus("variant", "ACTIVE")).thenReturn(Optional.of(variant));
        when(prescriptions.findByIdAndUserId("not-owned", user.getId())).thenReturn(Optional.empty());

        ShoppingService service = new ShoppingService(current, carts, items, wishlists, variants, prescriptions, lensOptions);
        ApiException error = assertThrows(ApiException.class, () -> service.add(
                new UsernamePasswordAuthenticationToken("u", null),
                new CartItemRequest("variant", 1, "not-owned", java.util.List.of("SINGLE_VISION"))));

        assertEquals("PRESCRIPTION_NOT_FOUND", error.code());
        verify(items, never()).save(any(CartItem.class));
    }

    @Test
    void addToCartRejectsUnavailableLensWithoutSavingItem() {
        User user = new User();
        Product product = new Product();
        product.setStatus("PUBLISHED");
        product.setBasePrice(BigDecimal.TEN);
        ProductVariant variant = new ProductVariant();
        variant.setProduct(product);
        variant.setQuantity(5);
        Cart cart = new Cart();
        cart.setUser(user);
        Prescription prescription = new Prescription();
        prescription.setUser(user);
        prescription.setProduct(product);
        prescription.setCustomerConfirmed(true);
        prescription.setSelectedLensCodes("SINGLE_VISION");
        LensCategory prescriptionCategory = new LensCategory();
        prescriptionCategory.setActive(true);
        prescriptionCategory.setRequiresPrescription(true);
        prescription.setLensCategory(prescriptionCategory);
        LensOption unavailable = new LensOption();
        unavailable.setCode("SINGLE_VISION");
        unavailable.setCategory("TYPE");
        unavailable.setLensCategory(prescriptionCategory);
        unavailable.setAvailable(false);
        unavailable.setAdditionalCost(BigDecimal.ZERO);
        when(current.require(any())).thenReturn(user);
        when(carts.findByUserIdAndStatus(any(), eq("ACTIVE"))).thenReturn(Optional.empty());
        when(carts.save(any())).thenReturn(cart);
        when(variants.findByIdAndStatus("variant", "ACTIVE")).thenReturn(Optional.of(variant));
        when(prescriptions.findByIdAndUserId("prescription", user.getId())).thenReturn(Optional.of(prescription));
        when(lensOptions.findByCode("SINGLE_VISION")).thenReturn(Optional.of(unavailable));

        ShoppingService service = new ShoppingService(current, carts, items, wishlists, variants, prescriptions, lensOptions);
        ApiException error = assertThrows(ApiException.class, () -> service.add(
                new UsernamePasswordAuthenticationToken("u", null),
                new CartItemRequest("variant", 1, "prescription", java.util.List.of("SINGLE_VISION"))));

        assertEquals("LENS_UNAVAILABLE", error.code());
        verify(items, never()).save(any(CartItem.class));
    }
}
