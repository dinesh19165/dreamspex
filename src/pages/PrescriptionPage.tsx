import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Eye, FileHeart, LoaderCircle, ShieldCheck } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import Button from '../components/ui/Button';
import SectionTitle from '../components/ui/SectionTitle';
import PrescriptionUpload from '../components/prescription/PrescriptionUpload';
import PrescriptionPreview from '../components/prescription/PrescriptionPreview';
import PrescriptionForm from '../components/prescription/PrescriptionForm';
import PrescriptionSummary from '../components/prescription/PrescriptionSummary';
import PrescriptionTable from '../components/prescription/PrescriptionTable';
import LensSelector from '../components/lens/LensSelector';
import { catalogService, toProduct, type CatalogProduct } from '../services/catalogService';
import {
  prescriptionService,
  recognizePrescription,
  uploadPrescription,
  validatePrescriptionFile,
  type LensCategory,
  type LensOption,
  type PrescriptionRecord,
  type PrescriptionUpload as UploadedPrescription,
  type PrescriptionValues,
} from '../services/prescriptionService';
import { useShop } from '../context/ShopContext';
import { useAuth } from '../context/useAuth';
import type { LensSelection, Prescription } from '../types';
import { formatINR } from '../utils/currency';
import { validatePrescription } from '../utils/prescriptionValidation';

const blankValues = (patientName = ''): PrescriptionValues => ({
  patientName, prescriptionDate: '', expiryDate: '', rightSph: '', rightCyl: '', rightAxis: '', rightAdd: '',
  leftSph: '', leftCyl: '', leftAxis: '', leftAdd: '', pd: '', rightPd: '', leftPd: '',
});

const lensWorkflowSteps = [
  { id: 1, label: 'Main category' },
  { id: 2, label: 'Child category' },
  { id: 3, label: 'Lens type' },
  { id: 4, label: 'Lens variant' },
  { id: 5, label: 'Coating' },
  { id: 6, label: 'Lens material' },
  { id: 7, label: 'Review & price' },
];

function fromRecord(record: PrescriptionRecord): PrescriptionValues {
  const text = (value: string | number | null) => value == null ? '' : String(value);
  return {
    patientName: record.patientName, prescriptionDate: record.prescriptionDate ?? '', expiryDate: record.expiryDate ?? '',
    rightSph: text(record.rightSph), rightCyl: text(record.rightCyl), rightAxis: text(record.rightAxis), rightAdd: text(record.rightAdd),
    leftSph: text(record.leftSph), leftCyl: text(record.leftCyl), leftAxis: text(record.leftAxis), leftAdd: text(record.leftAdd),
    pd: text(record.pd), rightPd: text(record.rightPd), leftPd: text(record.leftPd),
  };
}

function toPrescription(values: PrescriptionValues): Prescription {
  return {
    patientName: values.patientName, prescriptionDate: values.prescriptionDate, expiryDate: values.expiryDate,
    pd: values.pd, rightPd: values.rightPd, leftPd: values.leftPd,
    rightEye: { sph: values.rightSph, cyl: values.rightCyl, axis: values.rightAxis, add: values.rightAdd },
    leftEye: { sph: values.leftSph, cyl: values.leftCyl, axis: values.leftAxis, add: values.leftAdd },
  };
}

function extractionFieldErrors(fields: string[]) {
  const fieldNames: Record<string, string> = {
    patientName: 'patientName',
    rightSph: 'rightEye.sph',
    rightCyl: 'rightEye.cyl',
    rightAxis: 'rightEye.axis',
    leftSph: 'leftEye.sph',
    leftCyl: 'leftEye.cyl',
    leftAxis: 'leftEye.axis',
    pd: 'pd',
  };
  return Object.fromEntries(fields.map((field) => [
    fieldNames[field] ?? field,
    field === 'pd'
      ? 'PD is missing or ambiguous. Enter IPD or both right and left PD values.'
      : 'Missing or uncertain; check the original document.',
  ]));
}

export default function PrescriptionPage() {
  const { productId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const requestedVariantId = searchParams.get('variantId') ?? '';
  const buyNow = searchParams.get('buyNow') === '1';
  const requestedQuantity = Number(searchParams.get('quantity'));
  const purchaseQuantity = Number.isInteger(requestedQuantity) && requestedQuantity > 0 ? requestedQuantity : 1;
  const { user } = useAuth();
  const flowStorageKey = `dreamspex-lens-flow:${user?.id ?? 'anonymous'}:${productId}:${requestedVariantId}`;
  const { addConfiguredToCart, cartLoading } = useShop();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectUrlRef = useRef<string | undefined>(undefined);
  const [product, setProduct] = useState<CatalogProduct>();
  const [lensCategories, setLensCategories] = useState<LensCategory[]>([]);
  const [selectedLensCategory, setSelectedLensCategory] = useState<LensCategory>();
  const [expandedCategoryId, setExpandedCategoryId] = useState<string>();
  const [categoryOptions, setCategoryOptions] = useState<Record<string, LensOption[]>>({});
  const [loadingCategoryId, setLoadingCategoryId] = useState<string>();
  const [savedPrescriptions, setSavedPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [record, setRecord] = useState<PrescriptionRecord>();
  const [lensOptions, setLensOptions] = useState<LensOption[]>([]);
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [values, setValues] = useState<PrescriptionValues>(() => blankValues());
  const [uploaded, setUploaded] = useState<UploadedPrescription>();
  const [mode, setMode] = useState<'choice' | 'prescription' | 'details' | 'zero-power'>('choice');
  const [step, setStep] = useState<'details' | 'review' | 'lens'>('details');
  const [editingFromLens, setEditingFromLens] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [lensSelectionNotice, setLensSelectionNotice] = useState('');
  const [fileError, setFileError] = useState('');
  const [extractionError, setExtractionError] = useState('');
  const [pageError, setPageError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [ocrProgress, setOcrProgress] = useState<{ status: string; progress: number }>();
  const [confirmed, setConfirmed] = useState(false);
  const [flowRestored, setFlowRestored] = useState(false);
  const [reviewRequested, setReviewRequested] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFlowRestored(false);
    setSelectedLensCategory(undefined);
    setExpandedCategoryId(undefined);
    setCategoryOptions({});
    setLoadingCategoryId(undefined);
    setRecord(undefined);
    setLensOptions([]);
    setSelectedCodes([]);
    setMode('choice');
    setStep('details');
    Promise.all([catalogService.get(productId), prescriptionService.list(productId), prescriptionService.lensCategories()])
      .then(async ([nextProduct, prescriptions, categories]) => {
        if (!active) return;
        setProduct(nextProduct);
        setSavedPrescriptions(prescriptions);
        setLensCategories(categories);
        const savedFlow = window.sessionStorage.getItem(flowStorageKey);
        if (savedFlow) {
          try {
            const flow = JSON.parse(savedFlow) as {
              categoryId?: string;
              mode?: 'choice' | 'prescription' | 'details' | 'zero-power';
              recordId?: string;
              codes?: string[];
            };
            const category = categories.find((item) => item.active && item.id === flow.categoryId);
            if (category) {
              setSelectedLensCategory(category);
              if (category.requiresPrescription) {
                if (flow.mode !== 'choice' && flow.recordId) {
                  const saved = await prescriptionService.get(flow.recordId);
                  if (!active) return;
                  if (saved.lensCategoryId !== category.id) throw new Error('The saved lens category does not match this prescription.');
                  setRecord(saved);
                  setValues(fromRecord(saved));
                  setConfirmed(saved.customerConfirmed);
                  setMode('details');
                  setStep(saved.customerConfirmed ? 'lens' : 'details');
                  if (saved.customerConfirmed) {
                    const options = await prescriptionService.recommendations(saved.id);
                    if (!active) return;
                    setLensOptions(options);
                    setSelectedCodes((flow.codes ?? saved.selectedLensCodes).filter((code) =>
                      options.some((option) => option.code === code)));
                  }
                } else if (flow.mode !== 'choice') {
                  setMode('prescription');
                }
              } else if (flow.mode !== 'choice') {
                const options = await prescriptionService.lensOptions(category.id);
                if (!active) return;
                setLensOptions(options.filter((option) => option.available && option.additionalCost != null));
                setSelectedCodes((flow.codes ?? []).filter((code) => options.some((option) => option.code === code)));
                setMode('zero-power');
                setStep('lens');
              }
            }
          } catch (reason) {
            if (active) setPageError(reason instanceof Error ? reason.message : 'Unable to restore the saved lens setup.');
          }
        }
      })
      .catch((reason: unknown) => setPageError(reason instanceof Error ? reason.message : 'Unable to load prescription setup.'))
      .finally(() => {
        if (active) {
          setLoading(false);
          setFlowRestored(true);
        }
      });
    return () => { active = false; };
  }, [flowStorageKey, productId]);

  useEffect(() => {
    if (!flowRestored) return;
    if (!selectedLensCategory) {
      window.sessionStorage.removeItem(flowStorageKey);
      return;
    }
    window.sessionStorage.setItem(flowStorageKey, JSON.stringify({
      categoryId: selectedLensCategory.id,
      mode,
      recordId: record?.id,
      codes: selectedCodes,
    }));
  }, [flowRestored, flowStorageKey, mode, record?.id, selectedCodes, selectedLensCategory]);

  useEffect(() => () => {
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
  }, []);

  const mappedProduct = useMemo(() => product ? toProduct(product) : undefined, [product]);
  const selectedProduct = useMemo(() => {
    if (!mappedProduct) return undefined;
    const selectedVariant = product?.variants.find((variant) => variant.id === requestedVariantId)?.id;
    return { ...mappedProduct, variantId: requestedVariantId ? selectedVariant : mappedProduct.variantId };
  }, [mappedProduct, product, requestedVariantId]);
  const lensAdditionalPrice = useMemo(() => selectedCodes.reduce((sum, code) =>
    sum + (lensOptions.find((option) => option.code === code)?.additionalCost ?? 0), 0), [selectedCodes, lensOptions]);
  const preparationDays = useMemo(() => Math.max(0, ...selectedCodes.map((code) =>
    lensOptions.find((option) => option.code === code)?.preparationDays ?? 0)), [selectedCodes, lensOptions]);

  const ensureDraft = async (source: 'UPLOAD' | 'MANUAL' = 'MANUAL') => {
    if (record) return record;
    if (!product) throw new Error('The selected frame is not available.');
    if (!selectedLensCategory?.requiresPrescription) throw new Error('Choose a prescription lens category before entering prescription details.');
    const patientName = source === 'UPLOAD' ? '' : values.patientName || user?.name || '';
    const created = await prescriptionService.create({ ...values, patientName }, product.id, selectedLensCategory.id);
    setRecord(created);
    setValues(fromRecord(created));
    setSavedPrescriptions((current) => [created, ...current]);
    setMode('details');
    setStep('details');
    return created;
  };

  const handleFile = async (file: File) => {
    setFileError('');
    setExtractionError('');
    setValues((current) => ({ ...current, patientName: '' }));
    try {
      validatePrescriptionFile(file);
      setBusy(true);
      const draft = await ensureDraft('UPLOAD');
      setUploadProgress(0);
      const savedFile = await uploadPrescription(file, draft.id, setUploadProgress);
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = savedFile.previewUrl;
      setUploaded(savedFile);
      setMode('details');
      setStep('details');
      setOcrProgress({ status: file.type === 'application/pdf' ? 'Checking PDF text layer…' : 'Preparing local OCR…', progress: 0 });
      const recognized = await recognizePrescription(file, (status, progress) =>
        setOcrProgress({ status, progress }));
      const extracted = await prescriptionService.extract(draft.id, recognized.text, recognized.confidence);
      setRecord(extracted);
      setValues(fromRecord(extracted));
      setErrors(extractionFieldErrors(extracted.missingFields));
      setConfirmed(false);
      if (extracted.extractionStatus === 'LOW_CONFIDENCE') {
        setExtractionError('Some values are missing or unclear. Review every field and enter anything the document did not clearly show.');
      } else {
        setExtractionError(`Values extracted ${recognized.method === 'PDF_TEXT' ? 'from the PDF text layer' : 'from the document image'}. Verify them against your original prescription before confirming.`);
      }
    } catch (reason) {
      setFileError(reason instanceof Error ? reason.message : 'Unable to process the prescription file.');
    } finally {
      setBusy(false);
      setUploadProgress(0);
      setOcrProgress(undefined);
    }
  };

  const startManual = async () => {
    setFileError('');
    try {
      setBusy(true);
      const draft = await ensureDraft();
      setRecord(draft);
      setValues((current) => ({ ...current, patientName: current.patientName || user?.name || '' }));
      setMode('details');
      setStep('details');
    } catch (reason) {
      setFileError(reason instanceof Error ? reason.message : 'Unable to start manual entry.');
    } finally {
      setBusy(false);
    }
  };

  const toggleLensCategory = async (lensCategory: LensCategory) => {
    if (expandedCategoryId === lensCategory.id) {
      setExpandedCategoryId(undefined);
      return;
    }
    setExpandedCategoryId(lensCategory.id);
    setPageError('');
    if (categoryOptions[lensCategory.id]) return;

    setLoadingCategoryId(lensCategory.id);
    try {
      const options = await prescriptionService.lensOptions(lensCategory.id);
      setCategoryOptions((current) => ({
        ...current,
        [lensCategory.id]: options.filter((option) => option.available && option.additionalCost != null),
      }));
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : 'Unable to load lens types for this category.');
    } finally {
      setLoadingCategoryId((current) => current === lensCategory.id ? undefined : current);
    }
  };

  const returnToCategoryChoice = () => {
    setExpandedCategoryId(selectedLensCategory?.id);
    setMode('choice');
  };

  const chooseLensCategory = async (
    lensCategory: LensCategory,
    selectedTypeCode: string,
    configuredOptions: LensOption[],
  ) => {
    setBusy(true);
    setPageError('');
    try {
      const applicableOptions = configuredOptions.filter((option) =>
        option.available && option.additionalCost != null);
      const selectedType = applicableOptions.find((option) =>
        option.category === 'TYPE' && option.code === selectedTypeCode
          && option.lensCategoryId === lensCategory.id);
      if (!selectedType) throw new Error('Choose an active lens type in this category to continue.');

      setSelectedLensCategory(lensCategory);
      setRecord(undefined);
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = undefined;
      }
      setUploaded(undefined);
      setValues(blankValues(user?.name ?? ''));
      setErrors({});
      setSelectedCodes([selectedType.code]);
      setLensOptions(applicableOptions);
      setReviewRequested(false);
      setConfirmed(false);
      setEditingFromLens(false);
      if (lensCategory.requiresPrescription) {
        setMode('prescription');
        setStep('details');
        setFileError('');
        return;
      }
      if (!applicableOptions.some((option) => option.category === 'TYPE')) {
        throw new Error(`No active lens types are configured for ${lensCategory.name}.`);
      }
      setLensSelectionNotice('');
      setMode('zero-power');
      setStep('lens');
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : 'Unable to load lens options.');
    } finally {
      setBusy(false);
    }
  };

  const resume = async (saved: PrescriptionRecord) => {
    setBusy(true);
    setFileError('');
    try {
      const savedCategory = lensCategories.find((item) => item.id === saved.lensCategoryId);
      if (!savedCategory?.requiresPrescription) {
        throw new Error('This saved prescription is not linked to an active prescription category. Choose a lens category to continue.');
      }
      setSelectedLensCategory(savedCategory);
      setRecord(saved);
      setValues(fromRecord(saved));
      setConfirmed(saved.customerConfirmed);
      setMode('details');
      setStep(saved.customerConfirmed ? 'lens' : 'details');
      const document = saved.files[0];
      if (document) {
        const previewUrl = await prescriptionService.document(document.id);
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = previewUrl;
        setUploaded({ fileId: document.id, fileName: document.originalName, contentType: document.contentType, sizeBytes: document.sizeBytes, previewUrl });
      } else setUploaded(undefined);
      if (saved.customerConfirmed) {
        const options = await prescriptionService.recommendations(saved.id);
        setLensOptions(options);
        const eligibleCodes = saved.selectedLensCodes.filter((code) => options.some((option) => option.code === code));
        setSelectedCodes(eligibleCodes);
        setLensSelectionNotice(eligibleCodes.length < saved.selectedLensCodes.length
          ? 'A previously selected lens is no longer available for this prescription. Select an eligible lens to continue.'
          : '');
      } else setSelectedCodes(saved.selectedLensCodes);
    } catch (reason) {
      setFileError(reason instanceof Error ? reason.message : 'Unable to resume this prescription.');
    } finally {
      setBusy(false);
    }
  };

  const saveDetails = async () => {
    const nextErrors = validatePrescription(values, record?.pd ?? null);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setBusy(true);
    setPageError('');
    try {
      const draft = await ensureDraft();
      const updated = await prescriptionService.update(draft.id, values, product!.id, uploaded || draft.source === 'UPLOAD' ? 'UPLOAD' : 'MANUAL', selectedLensCategory!.id, editingFromLens,
        draft.extractionStatus, draft.extractionConfidence);
      setRecord(updated);
      setValues(fromRecord(updated));
      if (editingFromLens) {
        setConfirmed(true);
        const selectedTypeCode = selectedCodes.find((code) =>
          lensOptions.some((option) => option.code === code && option.category === 'TYPE'));
        const options = await prescriptionService.recommendations(updated.id, selectedTypeCode);
        const eligibleCodes = new Set(options.map((option) => option.code));
        const removedCodes = selectedCodes.filter((code) => !eligibleCodes.has(code));
        setLensOptions(options);
        setSelectedCodes(selectedCodes.filter((code) => eligibleCodes.has(code)));
        setLensSelectionNotice(removedCodes.length
          ? `${removedCodes.map((code) => lensOptions.find((option) => option.code === code)?.name ?? code).join(', ')} ${removedCodes.length === 1 ? 'is' : 'are'} no longer available for the updated prescription and ${removedCodes.length === 1 ? 'was' : 'were'} removed. Other selections were kept.`
          : '');
        setEditingFromLens(false);
        setStep('lens');
      } else {
        setConfirmed(false);
        setStep('review');
      }
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : 'Unable to save prescription values.');
    } finally {
      setBusy(false);
    }
  };

  const confirmPrescription = async () => {
    if (!record) return;
    const nextErrors = validatePrescription(values, record?.pd ?? null);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      setStep('details');
      return;
    }
    setBusy(true);
    setPageError('');
    try {
      const previousCodes = selectedCodes;
      const saved = await prescriptionService.update(record.id, values, product!.id, uploaded || record.source === 'UPLOAD' ? 'UPLOAD' : 'MANUAL', selectedLensCategory!.id, true,
        record.extractionStatus, record.extractionConfidence);
      setRecord(saved);
      setConfirmed(true);
      const selectedTypeCode = previousCodes.find((code) =>
        lensOptions.some((option) => option.code === code && option.category === 'TYPE'));
      const options = await prescriptionService.recommendations(saved.id, selectedTypeCode);
      setLensOptions(options);
      const eligibleCodes = [...new Set([...previousCodes, ...saved.selectedLensCodes])]
        .filter((code) => options.some((option) => option.code === code));
      const selectionBecameUnavailable = previousCodes.some((code) => !options.some((option) => option.code === code));
      setSelectedCodes(eligibleCodes);
      setLensSelectionNotice(selectionBecameUnavailable
        || saved.selectedLensCodes.some((code) => !eligibleCodes.includes(code))
        ? 'A previously selected lens is no longer available for this prescription. Select an eligible lens to continue.'
        : '');
      setStep('lens');
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : 'Prescription could not be confirmed.');
    } finally {
      setBusy(false);
    }
  };

  const addToCart = async () => {
    if (!selectedProduct || !product) return;
    setBusy(true);
    setPageError('');
    try {
      const isZeroPower = mode === 'zero-power';
      if (!selectedLensCategory) throw new Error('Choose a lens category before continuing.');
      if (!isZeroPower && !record) throw new Error('Select and confirm a prescription before choosing lenses.');
      const currentOptions = isZeroPower
        ? (await prescriptionService.lensOptions(selectedLensCategory.id,
          lensOptions.find((option) => option.category === 'TYPE' && selectedCodes.includes(option.code))?.code)).filter((option) =>
          option.available && option.additionalCost != null)
        : await prescriptionService.recommendations(record!.id,
          lensOptions.find((option) => option.category === 'TYPE' && selectedCodes.includes(option.code))?.code);
      setLensOptions(currentOptions);
      const currentCodes = selectedCodes.filter((code) => currentOptions.some((option) => option.code === code));
      if (currentCodes.length !== selectedCodes.length) {
        setSelectedCodes(currentCodes);
        setLensSelectionNotice('A previously selected lens is no longer available for this prescription. Select an eligible lens to continue.');
        throw new Error('A selected lens is no longer available. Select an eligible lens and try again.');
      }
      const selectedType = currentOptions.find((option) =>
        currentCodes.includes(option.code) && option.category === 'TYPE');
      const selectedModel = currentOptions.find((option) =>
        currentCodes.includes(option.code) && option.category === 'MODEL'
          && option.parentCode === selectedType?.code);
      if (!selectedType || selectedType.lensCategoryId !== selectedLensCategory.id) {
        throw new Error('Select a lens type from the chosen category before continuing.');
      }
      const availableChildCategories = currentOptions.filter((option) =>
        option.category === 'MODEL' && option.parentCode === selectedType.code);
      if (availableChildCategories.length && !selectedModel) {
        throw new Error('Select a child category for the chosen lens type before continuing.');
      }
      const configuredOptions = currentOptions.filter((option) => currentCodes.includes(option.code));
      const currentLens: LensSelection = {
        category: selectedLensCategory.name,
        type: selectedType.name,
        model: selectedModel?.name ?? '',
        material: configuredOptions.find((option) => option.category === 'MATERIAL')?.name ?? '',
        coatings: configuredOptions.filter((option) => option.category === 'COATING').map((option) => option.name),
        additionalPrice: configuredOptions.reduce((sum, option) => sum + (option.additionalCost ?? 0), 0),
        codes: currentCodes,
      };
      const savedPrescription = isZeroPower ? undefined : await prescriptionService.saveLenses(record!.id, currentCodes);
      if (savedPrescription) setRecord(savedPrescription);
      const prescriptionId = savedPrescription?.id ?? null;
      await addConfiguredToCart(selectedProduct, currentLens, prescriptionId, buyNow ? purchaseQuantity : 1, buyNow);
      window.sessionStorage.removeItem(flowStorageKey);
      navigate(buyNow ? '/checkout' : '/cart');
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : 'Unable to add this lens configuration to your cart.');
    } finally {
      setBusy(false);
    }
  };

  const viewPrescription = toPrescription(values);
  const loadingOcr = Boolean(ocrProgress);
  const hasLensType = selectedCodes.some((code) => lensOptions.some((option) =>
    option.code === code && option.category === 'TYPE' && option.available));
  const selectedLensType = lensOptions.find((option) =>
    option.category === 'TYPE' && option.available && selectedCodes.includes(option.code));
  const availableChildCategories = lensOptions.filter((option) =>
    option.category === 'MODEL' && option.available && option.parentCode === selectedLensType?.code);
  const selectedChildCategory = availableChildCategories.find((option) => selectedCodes.includes(option.code));
  const canContinueLensSelection = hasLensType
    && (!availableChildCategories.length || Boolean(selectedChildCategory));
  const isLensSelectionStep = (mode === 'details' || mode === 'zero-power') && step === 'lens';
  const lensOptionAppliesToSelectedType = (option: LensOption) => Boolean(selectedLensType
    && option.applicableTo.some((mapping) => mapping.lensCategoryId === selectedLensType.lensCategoryId
      && (mapping.lensTypeCode === null || mapping.lensTypeCode === selectedLensType.code)));
  const availableCoatings = lensOptions.filter((option) =>
    option.category === 'COATING' && option.available && lensOptionAppliesToSelectedType(option));
  const selectedCoatings = availableCoatings.filter((option) => selectedCodes.includes(option.code));
  const availableMaterials = lensOptions.filter((option) =>
    option.category === 'MATERIAL' && option.available && lensOptionAppliesToSelectedType(option));
  const selectedMaterial = availableMaterials.find((option) => selectedCodes.includes(option.code));
  const activeCategory = mode !== 'choice' ? selectedLensCategory : undefined;
  const currentWorkflowStep = reviewRequested ? 7
    : mode === 'choice' ? expandedCategoryId ? 2 : 1
    : !activeCategory ? 1
      : activeCategory.requiresPrescription && (!confirmed || !isLensSelectionStep) ? 4
        : !selectedLensType ? 3
          : availableChildCategories.length > 0 && !selectedChildCategory ? 4
            : availableCoatings.length > 0 && selectedCoatings.length === 0 && !selectedMaterial ? 5
              : availableMaterials.length > 0 && !selectedMaterial && selectedCoatings.length > 0 ? 6
                : 7;
  const workflowStatus = (stepId: number) => {
    if (stepId === 1) return activeCategory || expandedCategoryId ? 'complete' : 'current';
    if (stepId === 2) {
      if (selectedLensType) return 'complete';
      return mode === 'choice' && expandedCategoryId ? 'current' : 'pending';
    }
    if (!activeCategory) return 'pending';
    if (stepId === 3) return selectedLensType ? 'complete' : currentWorkflowStep === 3 ? 'current' : 'pending';
    if (stepId === 4) {
      if (activeCategory.requiresPrescription && (!confirmed || !isLensSelectionStep)) return 'current';
      if (selectedLensType && (!availableChildCategories.length || selectedChildCategory)) return 'complete';
      if (currentWorkflowStep === 4) return 'current';
      return 'pending';
    }
    if (stepId === 5) {
      if (reviewRequested && !selectedCoatings.length) return 'skipped';
      if (!availableCoatings.length) return selectedLensType ? 'skipped' : 'pending';
      if (selectedCoatings.length) return 'complete';
      if (currentWorkflowStep > 5) return 'skipped';
      return currentWorkflowStep === 5 ? 'current' : 'pending';
    }
    if (stepId === 6) {
      if (reviewRequested && !selectedMaterial) return 'skipped';
      if (!availableMaterials.length) return selectedLensType ? 'skipped' : 'pending';
      if (selectedMaterial) return 'complete';
      if (currentWorkflowStep > 6) return 'skipped';
      return currentWorkflowStep === 6 ? 'current' : 'pending';
    }
    return currentWorkflowStep === 7 ? 'current' : 'pending';
  };
  const activeRecordId = record?.id;

  useEffect(() => {
    if (mode !== 'details' || step !== 'lens' || !activeRecordId) return;
    let active = true;
    const refreshOptions = async () => {
      try {
        const currentTypeCode = selectedCodes.find((code) =>
          lensOptions.some((option) => option.code === code && option.category === 'TYPE'));
        const options = await prescriptionService.recommendations(activeRecordId, currentTypeCode);
        if (!active) return;
        setLensOptions(options);
        setSelectedCodes((current) => {
          const eligibleCodes = current.filter((code) => options.some((option) => option.code === code));
          if (eligibleCodes.length < current.length) {
            setLensSelectionNotice('A previously selected lens is no longer available for this prescription. Select an eligible lens to continue.');
          }
          return eligibleCodes;
        });
      } catch (reason) {
        if (active) setPageError(reason instanceof Error ? reason.message : 'Unable to refresh lens options.');
      }
    };
    window.addEventListener('focus', refreshOptions);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshOptions);
    };
  }, [activeRecordId, lensOptions, mode, selectedCodes, step]);

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <SectionTitle eyebrow="Personalized lens setup" title="Choose Your Lenses" description="Build a lens configuration that fits your frame and vision needs." />
        {loading ? <p className="mt-6 text-sm text-[var(--text-secondary)]">Loading selected frame and saved prescriptions…</p> : null}
        {pageError ? <p role="alert" className="mt-6 rounded-2xl border border-red-400/40 bg-red-400/10 p-4 text-sm text-red-200">{pageError}</p> : null}
        {!loading && product && selectedProduct ? <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(270px,0.78fr)_minmax(0,1.42fr)] xl:gap-7">
          <aside className="h-fit rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-sm lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--brand-green-dark)]">Your selected frame</p>
              <span className="rounded-full bg-[var(--brand-green)]/10 px-3 py-1 text-xs font-semibold text-[var(--brand-green-dark)]">{buyNow ? 'Buy now' : 'Add to cart'}</span>
            </div>
            <img src={selectedProduct.image} alt={selectedProduct.name} className="mt-4 aspect-[4/3] max-h-64 w-full rounded-2xl bg-[var(--bg-primary)] object-cover" />
            <h2 className="mt-4 text-xl font-semibold text-[var(--text-primary)]">{selectedProduct.name}</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{selectedProduct.brand} · {selectedProduct.category}</p>
            {purchaseQuantity > 1 ? <p className="mt-1 text-xs text-[var(--text-secondary)]">Quantity {purchaseQuantity}</p> : null}

            <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
              <div className="flex items-center justify-between gap-3"><h3 className="font-semibold text-[var(--text-primary)]">Configuration summary</h3><ShieldCheck className="h-4 w-4 text-[var(--brand-green-dark)]" /></div>
              <dl className="mt-3 space-y-3 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-[var(--text-secondary)]">Lens category</dt><dd className="text-right font-medium text-[var(--text-primary)]">{selectedLensCategory?.name ?? 'Choose a category'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-[var(--text-secondary)]">Lens type</dt><dd className="text-right font-medium text-[var(--text-primary)]">{selectedLensType ? `${selectedLensType.name}${selectedLensType.additionalCost != null ? ` · ${selectedLensType.additionalCost === 0 ? 'Included' : `+${formatINR(selectedLensType.additionalCost)}`}` : ''}` : 'Not selected'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-[var(--text-secondary)]">Lens variant</dt><dd className="text-right font-medium text-[var(--text-primary)]">{selectedChildCategory ? `${selectedChildCategory.name}${selectedChildCategory.additionalCost != null ? ` · ${selectedChildCategory.additionalCost === 0 ? 'Included' : `+${formatINR(selectedChildCategory.additionalCost)}`}` : ''}` : availableChildCategories.length ? 'Choose a variant' : 'No variant configured'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-[var(--text-secondary)]">Prescription</dt><dd className="text-right font-medium text-[var(--text-primary)]">{selectedLensCategory?.requiresPrescription ? confirmed ? 'Confirmed' : 'Required' : selectedLensCategory ? 'Not required' : 'Choose category'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-[var(--text-secondary)]">Coatings</dt><dd className="max-w-[65%] text-right font-medium text-[var(--text-primary)]">{selectedCoatings.length ? selectedCoatings.map((option) => `${option.name}${option.additionalCost != null ? ` · ${option.additionalCost === 0 ? 'Included' : `+${formatINR(option.additionalCost)}`}` : ''}`).join(', ') : 'None selected'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-[var(--text-secondary)]">Material</dt><dd className="text-right font-medium text-[var(--text-primary)]">{selectedMaterial ? `${selectedMaterial.name}${selectedMaterial.additionalCost != null ? ` · ${selectedMaterial.additionalCost === 0 ? 'Included' : `+${formatINR(selectedMaterial.additionalCost)}`}` : ''}` : 'None selected'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-[var(--text-secondary)]">Preparation</dt><dd className="text-right font-medium text-[var(--text-primary)]">{preparationDays ? `${preparationDays} days` : 'Not specified'}</dd></div>
              </dl>
            </div>

            <div className="mt-5 space-y-2 border-t border-[var(--border-subtle)] pt-4 text-sm">
              <div className="flex justify-between gap-3 text-[var(--text-secondary)]"><span>Frame</span><span>{formatINR(selectedProduct.price)}</span></div>
              <div className="flex justify-between gap-3 text-[var(--text-secondary)]"><span>Lens options</span><span>{lensAdditionalPrice === 0 ? 'Included' : `+${formatINR(lensAdditionalPrice)}`}</span></div>
              <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3"><span className="font-semibold text-[var(--text-primary)]">Total</span><span className="text-xl font-bold text-[var(--brand-green-dark)]">{formatINR(selectedProduct.price + lensAdditionalPrice)}</span></div>
            </div>
            {selectedLensCategory?.requiresPrescription ? <div className="mt-4 flex items-start gap-2 rounded-xl bg-[var(--bg-primary)] p-3 text-xs leading-5 text-[var(--text-secondary)]"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-green-dark)]" />Your prescription is stored privately and is not sent to an external OCR service.</div> : null}
          </aside>
          <section className="min-w-0 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-sm sm:p-7">
            <div className="mb-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-[var(--text-primary)]">Your lens journey</p><p className="text-xs text-[var(--text-secondary)]">{currentWorkflowStep === 1 ? 'Start by choosing a category' : currentWorkflowStep === 4 && selectedLensCategory?.requiresPrescription && !isLensSelectionStep ? 'Prescription required before lens options' : `Step ${currentWorkflowStep} of 7`}</p></div>
              <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
                {lensWorkflowSteps.map((workflowStep) => {
                  const status = workflowStatus(workflowStep.id);
                  return <li key={workflowStep.id} aria-current={status === 'current' ? 'step' : undefined} className={`min-w-0 rounded-xl border p-2.5 ${status === 'current' ? 'border-[var(--brand-green)] bg-[var(--brand-green)]/10' : status === 'complete' ? 'border-emerald-500/25 bg-emerald-500/5' : 'border-transparent'}`}>
                    <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${status === 'current' ? 'bg-[var(--brand-green)] text-[#101810]' : status === 'complete' ? 'bg-emerald-600 text-white' : status === 'skipped' ? 'bg-[var(--bg-card)] text-[var(--text-secondary)]' : 'bg-[var(--border-subtle)] text-[var(--text-secondary)]'}`}>{status === 'complete' ? <Check className="h-4 w-4" /> : status === 'skipped' ? '–' : workflowStep.id}</span>
                    <span className={`mt-2 block text-xs font-semibold leading-4 ${status === 'current' ? 'text-[var(--brand-green-dark)]' : 'text-[var(--text-secondary)]'}`}>{workflowStep.label}</span>
                    {status === 'skipped' ? <span className="mt-1 block text-[10px] text-[var(--text-secondary)]">{workflowStep.id === 4 ? 'Not required' : 'Optional'}</span> : null}
                  </li>;
                })}
              </ol>
            </div>
            {mode === 'choice' ? <div className="mt-6">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">1. Choose a main category</h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">Open a category to see its active lens types.</p>
              <div className="mt-4 space-y-3">
                {lensCategories.filter((item) => item.active).map((item) => {
                  const expanded = expandedCategoryId === item.id;
                  const configuredOptions = categoryOptions[item.id] ?? [];
                  const types = configuredOptions.filter((option) =>
                    option.category === 'TYPE' && option.available && option.lensCategoryId === item.id);
                  const selected = selectedLensCategory?.id === item.id;
                  const Chevron = expanded ? ChevronUp : ChevronDown;
                  return <article key={item.id} className={`overflow-hidden rounded-2xl border transition ${expanded ? 'border-[var(--brand-green)]/70 bg-[var(--bg-card)] shadow-sm' : 'border-[var(--border-subtle)] bg-[var(--bg-primary)]'}`}>
                    <button type="button" aria-expanded={expanded} aria-controls={`lens-types-${item.id}`} disabled={busy}
                      onClick={() => void toggleLensCategory(item)}
                      className="flex min-h-16 w-full items-center gap-3 p-4 text-left transition hover:bg-[var(--brand-green)]/5 disabled:opacity-60">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[var(--brand-green)]/10 text-[var(--brand-green-dark)]">{item.imageUrl ? <img src={item.imageUrl} alt="" className="h-full w-full object-cover" /> : item.requiresPrescription ? <FileHeart className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 font-semibold text-[var(--text-primary)]">{item.name}{selected ? <span className="rounded-full bg-[var(--brand-green)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--brand-green-dark)]">Current</span> : null}</span>
                        <span className="mt-1 block text-xs leading-5 text-[var(--text-secondary)]">{item.description || (item.requiresPrescription ? 'Prescription details are required.' : 'No prescription details required.')}</span>
                      </span>
                      <Chevron className="h-5 w-5 shrink-0 text-[var(--brand-green-dark)]" />
                    </button>
                    {expanded ? <div id={`lens-types-${item.id}`} className="border-t border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div><p className="text-xs font-semibold uppercase tracking-wide text-[var(--brand-green-dark)]">2. Child categories</p><p className="mt-1 text-sm font-medium text-[var(--text-primary)]">3. Select a lens type</p></div>
                        {types.length ? <span className="text-xs text-[var(--text-secondary)]">{types.length} available</span> : null}
                      </div>
                      {loadingCategoryId === item.id ? <p role="status" className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-sm text-[var(--text-secondary)]">Loading lens types…</p>
                        : types.length ? <div className="grid gap-2 sm:grid-cols-2">
                          {types.map((type) => {
                            const typeSelected = selected && selectedCodes.includes(type.code);
                            return <button key={type.code} type="button" aria-pressed={typeSelected} disabled={busy}
                              onClick={() => void chooseLensCategory(item, type.code, configuredOptions)}
                              className={`rounded-xl border p-3 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--brand-green)] disabled:opacity-60 ${typeSelected ? 'border-[var(--brand-green)] bg-[var(--brand-green)]/10' : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--brand-green)]/60'}`}>
                              <span className="mb-3 flex h-16 items-center gap-3">
                                {type.imageUrl ? <img src={type.imageUrl} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" loading="lazy" />
                                  : <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-green)]/10 text-[var(--brand-green-dark)]"><Eye className="h-5 w-5" /></span>}
                                <span className="flex min-w-0 flex-1 items-start justify-between gap-2"><span className="font-semibold text-[var(--text-primary)]">{type.name}</span>{typeSelected ? <Check className="h-4 w-4 shrink-0 text-[var(--brand-green-dark)]" /> : null}</span>
                              </span>
                              {type.benefits ? <span className="mt-1 block text-xs leading-4 text-[var(--text-secondary)]">{type.benefits}</span> : null}
                              <span className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-[var(--brand-green-dark)]">{type.additionalCost === 0 ? 'Included' : `+${formatINR(type.additionalCost ?? 0)}`}</span>
                                {type.preparationDays ? <span className="text-[var(--text-secondary)]">{type.preparationDays} days</span> : null}
                              </span>
                            </button>;
                          })}
                        </div> : <p className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-sm text-[var(--text-secondary)]">No active lens types are configured for this category.</p>}
                    </div> : null}
                  </article>;
                })}
                {!lensCategories.some((item) => item.active) ? <p className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-6 text-sm text-[var(--text-secondary)]">No active lens categories are configured. Please contact Dream Spex.</p> : null}
              </div>
            </div> : null}

            {mode === 'prescription' ? <>
              <button type="button" onClick={returnToCategoryChoice} className="mt-6 text-sm font-semibold text-[var(--brand-green-dark)] hover:underline">Change lens category</button>
              <p className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-sm text-[var(--text-secondary)]">Selected category: <span className="font-semibold text-[var(--text-primary)]">{selectedLensCategory?.name}</span></p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div><PrescriptionUpload onFile={(file) => void handleFile(file)} />{fileError ? <p role="alert" className="mt-3 text-sm text-red-300">{fileError}</p> : null}</div>
                <button type="button" disabled={busy} onClick={() => void startManual()} className="flex min-h-56 flex-col items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-6 text-center transition hover:border-[var(--brand-green)]/60 hover:bg-[var(--brand-green)]/5 disabled:opacity-50"><FileHeart className="h-9 w-9 text-[var(--brand-green-dark)]" /><span className="mt-4 text-lg font-semibold text-[var(--text-primary)]">Enter prescription manually</span><span className="mt-2 text-sm text-[var(--text-secondary)]">Add OD, OS, and PD values yourself</span><span className="mt-5 rounded-full border border-[var(--brand-green)]/40 px-4 py-2 text-sm font-semibold text-[var(--brand-green-dark)]">Enter details</span></button>
              </div>
              {savedPrescriptions.filter((saved) => saved.lensCategoryId === selectedLensCategory?.id).length ? <div className="mt-8 border-t border-[var(--border-subtle)] pt-6"><h2 className="font-semibold">Resume a saved prescription</h2><div className="mt-3 space-y-2">{savedPrescriptions.filter((saved) => saved.lensCategoryId === selectedLensCategory?.id).map((saved) => <button key={saved.id} type="button" disabled={busy} onClick={() => void resume(saved)} className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 text-left transition hover:border-[var(--brand-green)]/50"><span><span className="block font-medium">{saved.source === 'UPLOAD' ? 'Uploaded document' : 'Manual entry'}</span><span className="mt-1 block text-xs text-[var(--text-secondary)]">{saved.status}</span></span><span className="text-sm font-semibold text-[var(--brand-green-dark)]">Resume</span></button>)}</div></div> : null}
            </> : null}

            {mode === 'details' && step === 'details' ? <div className="mt-8">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-2xl font-semibold">Prescription Details</h2><p className="mt-2 text-sm text-[var(--text-secondary)]">OD means right eye. OS means left eye. Positive and negative values are supported.</p></div><button type="button" onClick={() => fileInputRef.current?.click()} className="rounded-full border border-[var(--brand-green)]/50 px-4 py-2 text-sm font-semibold text-[var(--brand-green-dark)]">{uploaded ? 'Replace document' : 'Upload document'}</button></div>
              {uploaded ? <div className="mb-6"><PrescriptionPreview fileName={uploaded.fileName} contentType={uploaded.contentType} sizeBytes={uploaded.sizeBytes} previewUrl={uploaded.previewUrl} onRemove={() => setUploaded(undefined)} onReplace={() => fileInputRef.current?.click()} /></div> : null}
              <input ref={fileInputRef} type="file" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" onChange={(event) => { const file = event.target.files?.[0]; if (file) void handleFile(file); event.currentTarget.value = ''; }} className="sr-only" />
              {uploadProgress ? <div className="mb-4" role="status"><p className="text-sm text-[var(--text-secondary)]">Uploading document… {uploadProgress}%</p><progress value={uploadProgress} max="100" className="mt-2 w-full accent-[var(--brand-green)]" /></div> : null}
              {loadingOcr ? <div className="mb-5 rounded-2xl border border-[var(--brand-green)]/30 bg-[var(--brand-green)]/10 p-4" role="status"><div className="flex items-center gap-3"><LoaderCircle className="h-5 w-5 animate-spin text-[var(--brand-green-dark)]" /><span>Processing document locally: {ocrProgress?.status}</span></div><progress value={Math.round((ocrProgress?.progress ?? 0) * 100)} max="100" className="mt-3 w-full accent-[var(--brand-green)]" /></div> : null}
              {fileError ? <p role="alert" className="mb-4 rounded-xl border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">{fileError}</p> : null}
              {extractionError ? <p role="status" className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">{extractionError}</p> : null}
              <PrescriptionForm value={viewPrescription} errors={errors} onChange={(next) => {
                const rightPd = next.rightPd ?? '';
                const leftPd = next.leftPd ?? '';
                const pdCents = Math.round(Number(rightPd) * 100) + Math.round(Number(leftPd) * 100);
                const totalPd = rightPd.trim() && leftPd.trim()
                  ? Number.isFinite(pdCents) ? (pdCents / 100).toFixed(2) : ''
                  : next.pd;
                const nextValues = {
                  ...values, patientName: next.patientName ?? '', prescriptionDate: next.prescriptionDate ?? '', expiryDate: next.expiryDate ?? '',
                  rightSph: next.rightEye.sph, rightCyl: next.rightEye.cyl, rightAxis: next.rightEye.axis, rightAdd: next.rightEye.add,
                  leftSph: next.leftEye.sph, leftCyl: next.leftEye.cyl, leftAxis: next.leftEye.axis, leftAdd: next.leftEye.add,
                  pd: totalPd, rightPd, leftPd,
                };
                setValues(nextValues);
                if (Object.keys(errors).length) setErrors(validatePrescription(nextValues, record?.pd ?? null));
                setConfirmed(false);
              }} />
              <Button fullWidth className="mt-8" disabled={busy || loadingOcr} onClick={() => void saveDetails()}>{busy ? 'Saving…' : editingFromLens ? 'Save Changes' : 'Review Prescription'}</Button>
            </div> : null}

            {mode === 'details' && step === 'review' ? <div className="mt-8 space-y-6">
              <div><h2 className="text-2xl font-semibold">Review Your Prescription</h2><p className="mt-2 text-sm text-[var(--text-secondary)]">Check each value against the original document. Missing information must be entered before continuing.</p></div>
              <PrescriptionSummary prescription={viewPrescription} />
              {uploaded ? <PrescriptionPreview fileName={uploaded.fileName} contentType={uploaded.contentType} sizeBytes={uploaded.sizeBytes} previewUrl={uploaded.previewUrl} onRemove={() => setUploaded(undefined)} onReplace={() => fileInputRef.current?.click()} /> : null}
              <p className="text-sm text-[var(--text-secondary)]">Selected frame: <span className="font-semibold text-[var(--text-primary)]">{selectedProduct.name}</span> · {formatINR(selectedProduct.price)}<br />Lens category: <span className="font-semibold text-[var(--text-primary)]">{selectedLensCategory?.name}</span></p>
              <button type="button" onClick={() => { setStep('details'); setConfirmed(false); }} className="text-sm font-semibold text-[var(--brand-green-dark)] hover:underline">Edit Prescription</button>
              <label className="flex items-start gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4 text-sm text-[var(--text-secondary)]"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1 accent-[#7CBF00]" />I confirm that these prescription details match the original document or my manual entry.</label>
              <Button fullWidth disabled={!confirmed || busy} onClick={() => void confirmPrescription()}>{busy ? 'Confirming…' : 'Confirm and Continue'}</Button>
            </div> : null}

            {(mode === 'details' || mode === 'zero-power') && step === 'lens' ? <div className="mt-8 space-y-8">
              <div><h2 className="text-2xl font-semibold">{mode === 'zero-power' ? `${selectedLensCategory?.name ?? 'Lens'} Selection` : 'Lens Selection'}</h2><p className="mt-2 text-sm text-[var(--text-secondary)]">Compare available options. Suggestions are not a prescription; consult an optician for complex needs.</p>
                <button type="button" disabled={busy} onClick={returnToCategoryChoice} className="mt-3 text-sm font-semibold text-[var(--brand-green-dark)] hover:underline">Change lens category</button>
              </div>
              {mode === 'details' ? <PrescriptionTable prescription={viewPrescription} /> : <p className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4 text-sm text-[var(--text-secondary)]">{selectedLensCategory?.name} · No prescription will be requested or attached to this item.</p>}
              {mode === 'details' ? <div className="flex justify-end">
                <button type="button" disabled={busy} onClick={() => {
                  setErrors({});
                  setPageError('');
                  setEditingFromLens(true);
                  setStep('details');
                }} className="rounded-full border border-[var(--brand-green)]/50 px-4 py-2 text-sm font-semibold text-[var(--brand-green-dark)] transition hover:bg-[var(--brand-green)]/10 disabled:cursor-not-allowed disabled:opacity-50">
                  Edit Prescription
                </button>
              </div> : null}
              {lensSelectionNotice ? <p role="status" className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-100">{lensSelectionNotice}</p> : null}
              {lensOptions.length ? <LensSelector options={lensOptions} selectedCodes={selectedCodes} onChange={(codes) => { setSelectedCodes(codes); setLensSelectionNotice(''); }} /> : <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-100">Lens options are not configured yet. Contact Dream Spex to continue.</p>}
              <div id="lens-configuration-review" className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-5">
                <h3 className="font-semibold">Configuration and price review</h3>
                <div className="mt-3 space-y-2 text-sm text-[var(--text-secondary)]">
                  <p>Frame: {selectedProduct.name} · {formatINR(selectedProduct.price)}</p>
                  <p>Lens category: {selectedLensCategory?.name ?? 'Not selected'}</p>
                  <p>Lens type: {selectedLensType?.name ?? 'Not selected'}{selectedLensType?.additionalCost != null ? ` · ${selectedLensType.additionalCost === 0 ? 'Included' : `+${formatINR(selectedLensType.additionalCost)}`}` : ''}</p>
                  {selectedChildCategory ? <p>Child category: {selectedChildCategory.name}{selectedChildCategory.additionalCost != null ? ` · ${selectedChildCategory.additionalCost === 0 ? 'Included' : `+${formatINR(selectedChildCategory.additionalCost)}`}` : ''}</p> : null}
                  {selectedCodes.filter((code) => code !== selectedLensType?.code
                    && !lensOptions.some((item) => item.category === 'MODEL' && item.code === code)).map((code) => {
                    const option = lensOptions.find((item) => item.code === code);
                    return option ? <p key={option.code}>{option.name}: {option.additionalCost == null || option.additionalCost === 0 ? 'Included' : `+${formatINR(option.additionalCost)}`}</p> : null;
                  })}
                  <p className="border-t border-[var(--border-subtle)] pt-2 font-semibold text-[var(--text-primary)]">Total: {formatINR(selectedProduct.price + lensAdditionalPrice)}</p>
                  {preparationDays ? <p>Preparation: {preparationDays} days</p> : null}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--brand-green)]/25 bg-[var(--brand-green)]/5 p-5"><div><p className="text-sm text-[var(--text-secondary)]">Total with lenses</p><p className="mt-1 text-2xl font-semibold text-[var(--brand-green-dark)]">{formatINR(selectedProduct.price + lensAdditionalPrice)}</p></div><Button disabled={!canContinueLensSelection || busy || cartLoading} onClick={() => void addToCart()}>{busy || cartLoading ? 'Adding…' : <><Check className="mr-2 h-4 w-4" />{buyNow ? 'Continue to Checkout' : 'Add to Cart'}</>}</Button></div>
            </div> : null}
          </section>
        </div> : null}
        {!loading && !product ? <p role="alert" className="mt-8 text-center text-sm text-red-300">{pageError || 'The selected frame could not be found.'}</p> : null}
      </main>
      <Footer />
    </div>
  );
}
