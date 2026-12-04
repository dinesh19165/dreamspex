package com.dreamspex.prescription;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "lens_categories")
public class LensCategory {
    @Id private String id = UUID.randomUUID().toString();
    @Column(nullable = false, unique = true, length = 120) private String name;
    @Column(nullable = false, length = 1000) private String description;
    @Column(name = "image_url", length = 1000) private String imageUrl;
    @Column(nullable = false) private boolean active;
    @Column(name = "requires_prescription", nullable = false) private boolean requiresPrescription;
    @Column(name = "display_order", nullable = false) private int displayOrder;
    @Column(name = "created_at", nullable = false) private Instant createdAt = Instant.now();
    @Column(name = "updated_at", nullable = false) private Instant updatedAt = Instant.now();

    public String getId() { return id; }
    public String getName() { return name; } public void setName(String value) { name = value; }
    public String getDescription() { return description; } public void setDescription(String value) { description = value; }
    public String getImageUrl() { return imageUrl; } public void setImageUrl(String value) { imageUrl = value; }
    public boolean isActive() { return active; } public void setActive(boolean value) { active = value; }
    public boolean isRequiresPrescription() { return requiresPrescription; } public void setRequiresPrescription(boolean value) { requiresPrescription = value; }
    public int getDisplayOrder() { return displayOrder; } public void setDisplayOrder(int value) { displayOrder = value; }

    @PreUpdate
    void updateTimestamp() { updatedAt = Instant.now(); }
}
