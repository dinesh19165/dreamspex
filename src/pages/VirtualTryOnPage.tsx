import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, CircleAlert, LoaderCircle, RotateCcw, ShoppingBag, Upload, Video, X } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import Button from '../components/ui/Button';
import TryOnControls from '../components/virtualTryOn/TryOnControls';
import TryOnPreview from '../components/virtualTryOn/TryOnPreview';
import { useShop } from '../context/ShopContext';
import { useAuth } from '../context/useAuth';
import { catalogService, toProduct, type CatalogProduct } from '../services/catalogService';
import { resolveCmsMediaUrl } from '../config/api';
import { formatINR } from '../utils/currency';
import { useFaceLandmarks } from '../hooks/useFaceLandmarks';
import type { TryOnControls as Controls, TryOnFrame, TryOnState } from '../types/virtualTryOn';

const initialControls: Controls = { scale: 1, offsetY: 0, rotation: 0 };
const maxPhotoSize = 10 * 1024 * 1024;
const allowedPhotoTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const catalogueFrameOverlay = '/assets/try-on/catalogue-frame.svg';

type TryOnProduct = {
  catalog: CatalogProduct;
  product: ReturnType<typeof toProduct>;
};

function isEyewearProduct(product: CatalogProduct) {
  const productDetails = `${product.name} ${product.categories.map((category) => category.name).join(' ')}`;
  return product.status.toUpperCase() === 'PUBLISHED'
    && (product.images ?? []).some((image) => Boolean(image.imageUrl))
    && !/contact\s*lenses?/i.test(productDetails)
    && (Boolean(product.frameShape || product.frameType) || /eyewear|eyeglasses|glasses|spectacles|sunglasses|frames?/i.test(productDetails));
}

function cameraErrorMessage(error: unknown) {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera permission was denied. Allow camera access in your browser settings, then try again.';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'No compatible camera was found. Connect a camera or upload a photo instead.';
  return 'The camera could not be started. Check that it is connected and not being used by another app.';
}

export default function VirtualTryOnPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const frameRailRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraRequestId = useRef(0);
  const photoRequestId = useRef(0);
  const uploadedImageRef = useRef<HTMLImageElement | null>(null);
  const [videoElement, setVideoElement] = useState<HTMLVideoElement | null>(null);
  const [cameraState, setCameraState] = useState<TryOnState>('idle');
  const [activeTab, setActiveTab] = useState<'camera' | 'upload'>('camera');
  const [products, setProducts] = useState<TryOnProduct[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState('');
  const [selectedProductId, setSelectedProductId] = useState(searchParams.get('productId') ?? '');
  const [controls, setControls] = useState<Controls>(initialControls);
  const [imageUrl, setImageUrl] = useState<string>();
  const [captureUrl, setCaptureUrl] = useState<string>();
  const [mediaAspectRatio, setMediaAspectRatio] = useState('4 / 3');
  const [pageError, setPageError] = useState('');
  const [frameImageError, setFrameImageError] = useState(false);
  const [cartActionError, setCartActionError] = useState('');
  const [cameraError, setCameraError] = useState('');
  const debug = searchParams.get('debug') === '1';
  const { addToCart, cartLoading, cartNotice, cartError } = useShop();
  const { role } = useAuth();
  const {
    landmarks,
    loading: detectionLoading,
    failed: detectionFailed,
    error: detectionError,
    detectUploadedImage,
    resetLandmarks,
  } = useFaceLandmarks(videoElement, cameraState === 'ready' && !imageUrl);
  const selectedEntry = products.find((entry) => entry.catalog.id === selectedProductId) ?? products[0];
  const selectedProduct = selectedEntry?.product;
  const tryOnImageUrl = resolveCmsMediaUrl(selectedEntry?.catalog.tryOnImageUrl);
  const selectedFrame: TryOnFrame | undefined = selectedProduct?.image
    ? { src: tryOnImageUrl ?? catalogueFrameOverlay, fallbackSrc: tryOnImageUrl ? catalogueFrameOverlay : selectedProduct.image }
    : undefined;
  const canAddToCart = Boolean(selectedProduct?.variantId && selectedProduct.stock !== 'Out of Stock');

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: '0', pageSize: '100', sort: 'newest' });
    setProductsLoading(true);
    setProductsError('');
    void catalogService.search(params)
      .then((response) => {
        if (cancelled) return;
        const nextProducts = response.items
          .filter(isEyewearProduct)
          .map((catalog) => {
            const resolvedCatalog = {
              ...catalog,
              tryOnImageUrl: resolveCmsMediaUrl(catalog.tryOnImageUrl),
            };
            const product = toProduct(resolvedCatalog);
            return {
              catalog: resolvedCatalog,
              product: { ...product, image: resolveCmsMediaUrl(product.image) ?? product.image },
            };
          })
          .filter((entry) => Boolean(entry.product.image));
        setProducts(nextProducts);
        setSelectedProductId((current) => nextProducts.find((entry) => (
          entry.catalog.id === current
          || entry.product.backendId === current
          || String(entry.product.id) === current
        ))?.catalog.id ?? nextProducts[0]?.catalog.id ?? '');
      })
      .catch((reason: unknown) => {
        if (!cancelled) setProductsError(reason instanceof Error ? reason.message : 'Unable to load eyewear products.');
      })
      .finally(() => {
        if (!cancelled) setProductsLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  const stopCamera = useCallback(() => {
    cameraRequestId.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setVideoElement(null);
  }, []);

  useEffect(() => () => {
    cameraRequestId.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    if (imageUrl) return () => URL.revokeObjectURL(imageUrl);
    return undefined;
  }, [imageUrl]);

  useEffect(() => {
    if (captureUrl) return () => URL.revokeObjectURL(captureUrl);
    return undefined;
  }, [captureUrl]);

  const requestCamera = async () => {
    photoRequestId.current += 1;
    setPageError('');
    setCameraError('');
    setActiveTab('camera');
    stopCamera();
    resetLandmarks();
    setImageUrl(undefined);
    uploadedImageRef.current = null;
    setCaptureUrl(undefined);
    setMediaAspectRatio('4 / 3');
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraState('unavailable');
      setCameraError('Camera access requires HTTPS or localhost and a browser with camera support.');
      return;
    }

    setCameraState('loading-camera');
    const requestId = ++cameraRequestId.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      if (requestId !== cameraRequestId.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stopCamera();
        setCameraState('failed');
        setCameraError('The camera preview could not be initialized. Please try again.');
        return;
      }
      video.srcObject = stream;
      await video.play();
      if (requestId !== cameraRequestId.current) return;
      setVideoElement(video);
      setCameraState('ready');
    } catch (reason) {
      if (requestId !== cameraRequestId.current) return;
      stopCamera();
      const denied = reason instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(reason.name);
      const unavailable = reason instanceof DOMException && ['NotFoundError', 'DevicesNotFoundError', 'OverconstrainedError'].includes(reason.name);
      setCameraState(denied ? 'denied' : unavailable ? 'unavailable' : 'failed');
      setCameraError(cameraErrorMessage(reason));
    }
  };

  const handleUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!allowedPhotoTypes.has(file.type) || file.size > maxPhotoSize) {
      setPageError('Choose a JPG, PNG, or WEBP photo no larger than 10 MB.');
      return;
    }
    photoRequestId.current += 1;
    stopCamera();
    resetLandmarks();
    setCameraError('');
    setPageError('');
    setCaptureUrl(undefined);
    setMediaAspectRatio('4 / 3');
    setImageUrl(URL.createObjectURL(file));
    setCameraState('loading-detection');
  };

  const handleImageLoad = useCallback((image: HTMLImageElement) => {
    if (image.src !== imageUrl || uploadedImageRef.current === image) return;
    uploadedImageRef.current = image;
    setMediaAspectRatio(`${image.naturalWidth} / ${image.naturalHeight}`);
    const requestId = photoRequestId.current;
    void detectUploadedImage(image).then(() => {
      if (requestId === photoRequestId.current && uploadedImageRef.current === image) setCameraState('ready');
    });
  }, [detectUploadedImage, imageUrl]);

  const handleImageError = useCallback(() => {
    photoRequestId.current += 1;
    uploadedImageRef.current = null;
    setCameraState('failed');
    setPageError('This image could not be opened. Choose a valid JPG, PNG, or WEBP photo.');
    resetLandmarks();
  }, [resetLandmarks]);

  const handleVideoMetadata = useCallback((width: number, height: number) => {
    if (width > 0 && height > 0) setMediaAspectRatio(`${width} / ${height}`);
  }, []);

  const removePhoto = () => {
    photoRequestId.current += 1;
    setImageUrl(undefined);
    uploadedImageRef.current = null;
    setCaptureUrl(undefined);
    setMediaAspectRatio('4 / 3');
    setCameraState('idle');
    setPageError('');
    resetLandmarks();
  };

  const selectTab = (tab: 'camera' | 'upload') => {
    setActiveTab(tab);
    setCameraError('');
    if (tab === 'upload') {
      stopCamera();
      setCameraState(imageUrl ? 'ready' : 'idle');
      if (!imageUrl) {
        setMediaAspectRatio('4 / 3');
        resetLandmarks();
      }
    } else if (imageUrl) {
      photoRequestId.current += 1;
      setImageUrl(undefined);
      uploadedImageRef.current = null;
      setCaptureUrl(undefined);
      setMediaAspectRatio('4 / 3');
      setCameraState('idle');
      resetLandmarks();
    }
  };

  const handleAddToCart = async () => {
    if (!selectedProduct || !canAddToCart) return;
    if (role !== 'CUSTOMER') {
      navigate('/login');
      return;
    }
    setCartActionError('');
    try {
      await addToCart(selectedProduct);
    } catch (reason) {
      setCartActionError(reason instanceof Error ? reason.message : 'Unable to add this frame to your cart.');
    }
  };

  const takePhoto = async () => {
    if (!landmarks || !selectedFrame) return;
    const source = imageUrl ? uploadedImageRef.current : videoRef.current;
    if (!source) return;
    const width = 'videoWidth' in source ? source.videoWidth : source.naturalWidth;
    const height = 'videoHeight' in source ? source.videoHeight : source.naturalHeight;
    if (!width || !height) return;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) {
      setPageError('Your browser could not create a try-on photo.');
      return;
    }
    try {
      context.drawImage(source, 0, 0, width, height);
      const loadFrameImage = async (src: string) => {
        const frameImage = new Image();
        frameImage.crossOrigin = 'anonymous';
        frameImage.src = src;
        await frameImage.decode();
        return frameImage;
      };
      let frameImage: HTMLImageElement;
      try {
        frameImage = await loadFrameImage(selectedFrame.src);
      } catch (error) {
        if (!selectedFrame.fallbackSrc) throw error;
        frameImage = await loadFrameImage(selectedFrame.fallbackSrc);
      }
      const frameWidth = Math.min(width, landmarks.eyeDistance * width * 2.35 * controls.scale);
      const frameHeight = frameWidth * frameImage.naturalHeight / frameImage.naturalWidth;
      context.save();
      context.translate(landmarks.eyeCenter.x * width, (landmarks.eyeCenter.y + controls.offsetY) * height);
      context.rotate((landmarks.rotation + controls.rotation) * Math.PI / 180);
      context.drawImage(frameImage, -frameWidth / 2, -frameHeight / 2, frameWidth, frameHeight);
      context.restore();
      setPageError('');
      setCaptureUrl(canvas.toDataURL('image/png'));
    } catch {
      setPageError('Your browser could not save this preview. You can still try on and view the selected product.');
    }
  };

  const statusText = cameraState === 'loading-camera'
      ? 'Starting camera...'
      : cameraState === 'loading-detection' || detectionLoading
        ? 'Detecting your face...'
        : landmarks
          ? 'Try on your selected frame'
          : cameraState === 'ready'
            ? 'Position your face in view to try on a frame.'
            : 'Start your camera or upload a photo to begin.';
  const noFaceDetected = detectionFailed && !detectionLoading;

  return <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
    <Navbar />
    <main className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-10 lg:px-8">
      <header className="mb-3 flex items-center justify-between gap-3 sm:mb-5">
        <div>
          <p className="hidden text-[10px] font-semibold uppercase tracking-[0.24em] text-[var(--brand-green-dark)] sm:block sm:text-xs">Virtual try-on</p>
          <h1 className="mt-0 text-xl font-semibold tracking-tight text-[var(--text-primary)] sm:mt-1 sm:text-3xl">
            <span className="sm:hidden">Virtual Try-On</span>
            <span className="hidden sm:inline">Find the frame that feels like you</span>
          </h1>
        </div>
        <p className="hidden max-w-xs text-right text-sm leading-6 text-[var(--text-secondary)] md:block">Try real Dream Spex frames with live face tracking or a photo on your device.</p>
      </header>

      <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.65fr)] lg:gap-6">
        <section aria-label="Virtual try-on preview" className="min-w-0 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 shadow-sm sm:rounded-[28px] sm:p-5">
          <div className="relative overflow-hidden rounded-[20px] bg-[var(--bg-secondary)] sm:rounded-[24px]">
            <TryOnPreview
              videoRef={videoRef}
              imageUrl={imageUrl}
              landmarks={landmarks}
              frame={selectedFrame}
              controls={controls}
              debug={debug}
              onFrameImageError={() => setFrameImageError(true)}
              onImageLoad={handleImageLoad}
              onImageError={handleImageError}
              onVideoMetadata={handleVideoMetadata}
              aspectRatio={mediaAspectRatio}
            />
            {!imageUrl && cameraState !== 'ready' ? <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[var(--bg-secondary)]/95 px-5 pb-16 pt-5 text-center sm:gap-3 sm:pb-20 sm:p-8">
              {selectedProduct?.image ? <img src={selectedProduct.image} alt="" crossOrigin="anonymous" className="absolute inset-0 h-full w-full object-cover" /> : null}
              <div className={`absolute inset-0 ${selectedProduct?.image ? 'bg-gradient-to-t from-black/65 via-black/20 to-black/5' : 'bg-[var(--bg-secondary)]/95'}`} />
              {cameraState === 'loading-camera' || cameraState === 'loading-detection' || detectionLoading
                ? <LoaderCircle className="relative z-[1] h-9 w-9 animate-spin text-white" />
                : <Video className={`relative z-[1] h-9 w-9 ${selectedProduct?.image ? 'text-white' : 'text-[var(--brand-green-dark)]'}`} />}
              <div className={`relative z-[1] rounded-2xl px-4 py-2 ${selectedProduct?.image ? 'bg-black/25 text-white backdrop-blur-sm' : 'text-[var(--text-primary)]'}`}>
                <p className="text-sm font-semibold sm:text-lg">{cameraError || (activeTab === 'upload' ? 'Choose a photo to see how this frame looks.' : statusText)}</p>
                {selectedProduct?.image && !cameraError ? <p className="mt-1 text-xs text-white/90">Product photo · Start camera or choose your photo to try it on</p> : null}
                {cameraError ? <p className="mt-1 max-w-md text-xs text-white/90 sm:text-sm">You can also switch to Upload Photo to try on a picture from this device.</p> : null}
              </div>
              {cameraError && activeTab === 'camera' && (cameraState === 'denied' || cameraState === 'failed')
                ? <div className="relative z-[1]"><Button onClick={() => void requestCamera()}><Camera className="mr-2 h-4 w-4" />Try Camera Again</Button></div>
                : !cameraError && cameraState !== 'loading-camera' && cameraState !== 'loading-detection' && !detectionLoading
                  ? activeTab === 'camera'
                    ? <div className="relative z-[1]"><Button onClick={() => void requestCamera()}><Camera className="mr-2 h-4 w-4" />Start Camera</Button></div>
                    : <div className="relative z-[1]"><Button onClick={() => fileInputRef.current?.click()}><Upload className="mr-2 h-4 w-4" />Choose Photo</Button></div>
                  : null}
            </div> : null}
            {cameraState === 'loading-detection' || detectionLoading ? <div role="status" className="absolute inset-x-3 bottom-16 flex items-center gap-2 rounded-xl bg-black/70 px-4 py-3 text-sm text-white sm:inset-x-4 sm:bottom-20"><LoaderCircle className="h-4 w-4 animate-spin" />Detecting your face on this device...</div> : null}
            {noFaceDetected ? <div role="status" className="absolute inset-x-3 bottom-16 flex items-start gap-3 rounded-2xl border border-amber-400/20 bg-[var(--bg-card)] p-4 text-sm text-[var(--text-secondary)] sm:inset-x-4 sm:bottom-20"><CircleAlert className="h-5 w-5 shrink-0 text-amber-500" /><div><p className="font-semibold text-[var(--text-primary)]">No face detected</p><p className="mt-1">Face the camera directly, improve lighting, and move closer to the camera.</p></div></div> : null}
            {imageUrl ? <button type="button" onClick={removePhoto} aria-label="Remove uploaded photo" className="absolute right-3 top-3 rounded-full bg-black/70 p-2 text-white transition hover:bg-black"><X className="h-4 w-4" /></button> : null}
            <div className="absolute inset-x-0 bottom-0 z-10 flex justify-center p-3 sm:p-4">
              <div className="flex w-full max-w-sm rounded-full border border-white/60 bg-white/95 p-1 shadow-lg backdrop-blur" role="tablist" aria-label="Try-on method">
                <button type="button" role="tab" aria-selected={activeTab === 'camera'} onClick={() => selectTab('camera')} className={`flex flex-1 items-center justify-center gap-2 rounded-full px-3 py-2.5 text-sm font-semibold transition ${activeTab === 'camera' ? 'bg-[var(--brand-green-dark)] text-white' : 'text-[#334238]'}`}><Camera className="h-4 w-4" />Camera</button>
                <button type="button" role="tab" aria-selected={activeTab === 'upload'} onClick={() => selectTab('upload')} className={`flex flex-1 items-center justify-center gap-2 rounded-full px-3 py-2.5 text-sm font-semibold transition ${activeTab === 'upload' ? 'bg-[var(--brand-green-dark)] text-white' : 'text-[#334238]'}`}><Upload className="h-4 w-4" />Upload Photo</button>
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2.5 sm:mt-4 sm:gap-3">
            {activeTab === 'camera' ? <>
              {cameraState === 'ready' ? <Button variant="secondary" onClick={() => { stopCamera(); setCameraState('idle'); resetLandmarks(); }}><Video className="mr-2 h-4 w-4" />Stop Camera</Button> : null}
              {landmarks && selectedFrame && !imageUrl ? <Button variant="ghost" onClick={takePhoto}>Take Photo</Button> : null}
            </> : <>
              {imageUrl ? <Button onClick={() => fileInputRef.current?.click()}><Upload className="mr-2 h-4 w-4" />Replace Photo</Button> : null}
              {imageUrl ? <Button variant="secondary" onClick={removePhoto}><X className="mr-2 h-4 w-4" />Remove Photo</Button> : null}
              {landmarks && selectedFrame && imageUrl ? <Button variant="ghost" onClick={takePhoto}>Save Try-On Photo</Button> : null}
            </>}
            <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={handleUpload} className="sr-only" />
          </div>
          {pageError ? <p role="alert" className="mt-3 rounded-xl bg-red-400/10 p-3 text-sm text-red-700">{pageError}</p> : null}
          {frameImageError ? <p role="alert" className="mt-3 rounded-xl bg-amber-400/10 p-3 text-sm text-amber-800">The selected frame image could not be loaded. Try another product or refresh the catalogue.</p> : null}
          {detectionError ? <p role="alert" className="mt-3 rounded-xl bg-red-400/10 p-3 text-sm text-red-700">{detectionError}</p> : null}
          {activeTab === 'upload' && !imageUrl ? <p className="mt-3 text-xs text-[var(--text-secondary)] sm:text-sm">JPG, PNG, or WEBP · up to 10 MB. Your photo stays on this device.</p> : null}
          {landmarks ? <div className="mt-5"><TryOnControls controls={controls} onChange={setControls} onReset={() => setControls(initialControls)} /></div> : null}
        </section>

        <aside className="min-w-0 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm sm:rounded-[28px] sm:p-6">
          {selectedEntry ? <>
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[var(--brand-green-dark)]">Your selection</p>
            <div className="mt-3 flex items-center gap-3">
              <div className="flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-2xl bg-[var(--bg-secondary)] p-2 sm:h-20 sm:w-20">
                <img src={selectedProduct?.image} alt="" crossOrigin="anonymous" className="h-full w-full object-contain" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-base font-semibold text-[var(--text-primary)] sm:text-lg">{selectedProduct?.name}</h2>
                <p className="mt-0.5 text-base font-semibold text-[var(--brand-green-dark)]">{formatINR(selectedProduct?.price ?? 0)}</p>
                {selectedProduct?.stock === 'Out of Stock' ? <span className="mt-1 inline-block text-xs font-medium text-red-700">Out of stock</span> : null}
              </div>
            </div>
            {!tryOnImageUrl ? <p className="mt-3 rounded-xl bg-[var(--bg-secondary)] px-3 py-2 text-[11px] leading-4 text-[var(--text-secondary)]">A classic frame overlay is shown for try-on.</p> : null}
            <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
              <Link to={`/products/${encodeURIComponent(selectedEntry.catalog.id)}`} className="inline-flex items-center justify-center rounded-full border border-[var(--border-subtle)] px-4 py-2.5 text-center text-sm font-semibold text-[var(--text-primary)] transition hover:border-[var(--brand-green)] hover:text-[var(--brand-green-dark)]">View Product</Link>
              {canAddToCart ? <Button onClick={() => void handleAddToCart()} disabled={cartLoading} fullWidth><ShoppingBag className="mr-2 h-4 w-4" />{cartLoading ? 'Adding...' : 'Add to Cart'}</Button> : null}
            </div>
            {!canAddToCart ? <p className="mt-2 text-[11px] text-[var(--text-secondary)]">This product has no available variant to add to your cart.</p> : null}
            {cartActionError || cartError ? <p role="alert" className="mt-2 text-sm text-red-700">{cartActionError || cartError}</p> : null}
            {cartNotice ? <p role="status" className="mt-2 text-sm text-emerald-700">{cartNotice}</p> : null}
            {captureUrl ? <Button variant="ghost" className="mt-3 w-full" onClick={() => setCaptureUrl(undefined)}><RotateCcw className="mr-2 h-4 w-4" />Retake Photo</Button> : null}
          </> : <>
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[var(--brand-green-dark)]">Your selection</p>
            <p className="mt-3 text-sm text-[var(--text-secondary)]">Choose a frame to see its details.</p>
            {productsLoading ? <div role="status" className="mt-4 flex items-center gap-3 text-sm text-[var(--text-secondary)]"><LoaderCircle className="h-4 w-4 animate-spin text-[var(--brand-green)]" />Loading published products...</div> : null}
            {productsError ? <div role="alert" className="mt-4 rounded-xl bg-red-400/10 p-3 text-sm text-red-700">{productsError}</div> : null}
            {!productsLoading && !productsError ? <p className="mt-4 text-sm text-[var(--text-secondary)]">No published eyewear with product images is available right now.</p> : null}
          </>}
          {selectedEntry ? <section aria-labelledby="frame-picker-title" className="mt-4 border-t border-[var(--border-subtle)] pt-3">
              <div className="mb-2 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--brand-green-dark)]">Explore frames</p>
                  <h3 id="frame-picker-title" className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">Swipe to choose another</h3>
                </div>
                <div className="flex items-center gap-1.5">
                  {products.length ? <span className="mr-1 whitespace-nowrap text-xs text-[var(--text-secondary)]">{products.length} frames</span> : null}
                  {products.length > 3 ? <>
                    <button type="button" onClick={() => frameRailRef.current?.scrollBy({ left: -280, behavior: 'smooth' })} aria-label="Scroll frames left" className="rounded-full border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] transition hover:border-[var(--brand-green)] hover:text-[var(--brand-green-dark)]">
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => frameRailRef.current?.scrollBy({ left: 280, behavior: 'smooth' })} aria-label="Scroll frames right" className="rounded-full border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] transition hover:border-[var(--brand-green)] hover:text-[var(--brand-green-dark)]">
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </> : null}
                </div>
              </div>
              {productsLoading ? <div role="status" className="flex items-center gap-3 py-3 text-xs text-[var(--text-secondary)]"><LoaderCircle className="h-4 w-4 animate-spin text-[var(--brand-green)]" />Loading frames...</div> : null}
              {productsError ? <div role="alert" className="rounded-xl bg-red-400/10 p-3 text-sm text-red-700">{productsError}</div> : null}
              {products.length ? <div ref={frameRailRef} aria-label="Available eyewear frames" className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto overscroll-x-contain pb-2" style={{ scrollbarWidth: 'thin' }}>
                {products.map(({ catalog, product }) => {
                  const isSelected = selectedEntry?.catalog.id === catalog.id;
                  return <button
                    key={catalog.id}
                    type="button"
                    onClick={() => { setSelectedProductId(catalog.id); setControls(initialControls); setCaptureUrl(undefined); setFrameImageError(false); }}
                    aria-pressed={isSelected}
                    className={`w-[112px] shrink-0 snap-start rounded-xl border p-1.5 text-left transition sm:w-[148px] sm:p-2 ${isSelected ? 'border-[var(--brand-green)] bg-[var(--brand-green)]/10 shadow-sm' : 'border-[var(--border-subtle)] bg-[var(--bg-primary)] hover:border-[var(--brand-green)]/60'}`}
                  >
                    <span className="relative flex h-16 items-center justify-center overflow-hidden rounded-lg bg-[var(--bg-secondary)] p-1.5 sm:h-20">
                      <img src={product.image} alt="" loading="lazy" crossOrigin="anonymous" className="h-full w-full object-contain" />
                      {isSelected ? <span aria-hidden="true" className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--brand-green)] text-xs font-bold text-white">✓</span> : null}
                    </span>
                    <span className="mt-1.5 block truncate text-[11px] font-semibold text-[var(--text-primary)]">{product.name}</span>
                    <span className="mt-0.5 block text-[11px] font-medium text-[var(--brand-green-dark)]">{formatINR(product.price)}</span>
                  </button>;
                })}
              </div> : null}
            </section> : null}
        </aside>
      </div>
    </main>
    <Footer />
    {captureUrl ? <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 px-4 py-8 backdrop-blur-xl" role="dialog" aria-modal="true" aria-label="Try-on photo preview">
      <div className="w-full max-w-2xl rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6">
        <div className="flex items-center justify-between"><p className="text-sm uppercase tracking-[0.3em] text-cyan-300">Try-On Preview</p><button type="button" onClick={() => setCaptureUrl(undefined)} aria-label="Close preview" className="rounded-full p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]"><X className="h-5 w-5" /></button></div>
        <img src={captureUrl} alt="Your try-on preview" className="mt-5 max-h-[65vh] w-full rounded-[20px] object-contain" />
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <Button variant="ghost" onClick={() => setCaptureUrl(undefined)}><RotateCcw className="mr-2 h-4 w-4" />Retake Photo</Button>
          <a href={captureUrl} download="dream-spex-try-on.png" className="inline-flex items-center justify-center rounded-full bg-[#7CBF00] px-5 py-3 text-sm font-semibold text-[var(--text-primary)]">Save Photo</a>
        </div>
      </div>
    </div> : null}
  </div>;
}
