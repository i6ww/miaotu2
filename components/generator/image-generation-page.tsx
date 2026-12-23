'use client';
/* eslint-disable @next/next/no-img-element */

import { useState, useRef, useEffect, useCallback, useMemo, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { takeRemix, type HistoryDraft } from '@/lib/history-remix';
import { useRecharge } from '@/app/(dashboard)/recharge/recharge-context';
import {
  Loader2,
  AlertCircle,
  Sparkles,
  Dices,
  Image as ImageIcon,
  Aperture,
  Coins,
  ImagePlus,
  Layers,
  Ratio,
  Scan,
  SlidersHorizontal,
} from 'lucide-react';
import { cn, formatBalance } from '@/lib/utils';
import { StudioOption } from './studio-option';
import styles from './studio-composer.module.css';
import { compressImageToWebP, fileToBase64 } from '@/lib/image-compression';
import { MAX_REFERENCE_IMAGES } from '@/lib/image-limits';
import type { Generation, SafeImageModel, DailyLimitConfig } from '@/types';
import { toast } from '@/components/ui/toaster';
import type { Task } from '@/components/generator/result-gallery';
import { InlineToggle } from '@/components/generator/inline-toggle';
import { ReferenceImageInput } from '@/components/generator/reference-image-input';
import { useSiteConfig } from '@/components/providers/site-config-provider';
import { CustomSelect } from '@/components/ui/select-custom';
import { GenerationErrorAlert } from '@/components/generator/generation-error-alert';
import {
  buildTaskFromGeneration,
  deleteGenerationRecord,
  deleteGenerationRecords,
  fetchGenerationSubmit,
  fetchPendingGenerationTasks,
  fetchRecentUserGenerations,
  filterGenerationsByKind,
  filterTasksByKind,
  isFailedGenerationStatus,
  isTerminalGenerationStatus,
  mergeGenerationsById,
  mergeTasksById,
  pollGenerationTask,
  replaceActiveTasks,
  type ReusableImageReference,
} from '@/lib/generation-client';
import { getGenerationErrorCopy } from '@/lib/polling-utils';
import { DEFAULT_IMAGE_QUALITY, getQualityOptions, resolveImageQuality } from '@/lib/image-quality';

const ResultGallery = dynamic(
  () => import('@/components/generator/result-gallery').then((mod) => mod.ResultGallery),
  {
    ssr: false,
    loading: () => (
      <div className="surface p-6 text-sm text-foreground/50">Loading results...</div>
    ),
  }
);

interface DailyUsage {
  imageCount: number;
  videoCount: number;
  characterCardCount: number;
}

export interface ImageGenerationPageProps {
  embedded?: boolean;
  createModeSwitcher?: ReactNode;
  externalReference?: ReusableImageReference | null;
  onClearExternalReference?: () => void;
  onReuseGeneration?: (generation: Generation, target: 'image' | 'video') => void;
  onGenerationDeleted?: (generationId: string) => void;
  isActive?: boolean;
}

function getImageResolution(
  model: SafeImageModel,
  aspectRatio: string,
  imageSize?: string
): string {
  if (model.features.imageSize && imageSize) {
    const sizeBucket = model.resolutions[imageSize];
    if (sizeBucket && typeof sizeBucket === 'object') {
      const resolved = (sizeBucket as Record<string, string>)[aspectRatio];
      if (typeof resolved === 'string') return resolved;
    }
  }

  const ratioBucket = model.resolutions[aspectRatio];
  if (typeof ratioBucket === 'string') return ratioBucket;
  if (ratioBucket && typeof ratioBucket === 'object' && imageSize) {
    const resolved = (ratioBucket as Record<string, string>)[imageSize];
    if (typeof resolved === 'string') return resolved;
  }

  return '';
}

export function ImageGenerationPage({
  embedded = false,
  createModeSwitcher,
  externalReference = null,
  onClearExternalReference,
  onReuseGeneration,
  onGenerationDeleted,
  isActive = true,
}: ImageGenerationPageProps) {
  const router = useRouter();
  const { checkBalance, refreshBalance } = useRecharge();
  const siteConfig = useSiteConfig();
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const refreshGenerationFeedRef = useRef<() => Promise<void>>(async () => {});
  const deletedGenerationIdsRef = useRef<Set<string>>(new Set());
  const imagesRef = useRef<Array<{ file: File; preview: string }>>([]);
  const isActiveRef = useRef(isActive);
  const submissionLockRef = useRef(false);

  const [availableModels, setAvailableModels] = useState<SafeImageModel[]>([]);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [dailyUsage, setDailyUsage] = useState<DailyUsage>({
    imageCount: 0,
    videoCount: 0,
    characterCardCount: 0,
  });
  const [dailyLimits, setDailyLimits] = useState<DailyLimitConfig>({
    imageLimit: 0,
    videoLimit: 0,
    characterCardLimit: 0,
  });
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [aspectRatio, setAspectRatio] = useState<string>('1:1');
  const [imageSize, setImageSize] = useState<string>('1K');
  const [quality, setQuality] = useState<string>(DEFAULT_IMAGE_QUALITY);
  const [prompt, setPrompt] = useState('');
  const pageRef = useRef<HTMLDivElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const [feedState, setFeedState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [quantity, setQuantity] = useState('1');
  const [advanced, setAdvanced] = useState(false);
  const advancedButton = useRef<HTMLButtonElement>(null);
  const advancedPanel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!advanced) return;
    function dismiss(event: PointerEvent) {
      if (!(event.target instanceof Element)) return;
      if (advancedPanel.current?.contains(event.target) || advancedButton.current?.contains(event.target)) return;
      if (event.target.closest('[role="listbox"]')) return;
      setAdvanced(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[role="listbox"]')) return;
      setAdvanced(false);
      advancedButton.current?.focus({ preventScroll: true });
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [advanced]);

  useEffect(() => {
    const input = promptRef.current;
    if (embedded || !input) return;
    input.style.height = 'auto';
    input.style.height = input.scrollHeight + 'px';
  }, [embedded, prompt]);

  useEffect(() => {
    const input = promptRef.current;
    const page = pageRef.current;
    if (!input || !page) return;
    const dock = dockRef.current;
    if (dock) {
      const resize = new ResizeObserver(() => page.style.setProperty('--dock-height', dock.offsetHeight + 'px'));
      resize.observe(dock);
      return () => resize.disconnect();
    }

    const observer = new ResizeObserver(() => {
      const defaultHeight = parseFloat(getComputedStyle(input).getPropertyValue('--prompt-height'));
      page.style.setProperty('--prompt-growth', `${input.offsetHeight - defaultHeight}px`);
    });
    observer.observe(input);
    return () => observer.disconnect();
  }, []);
  const [images, setImages] = useState<Array<{ file: File; preview: string }>>([]);
  const [generations, setGenerations] = useState<Generation[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [compressedCache, setCompressedCache] = useState<Map<File, string>>(new Map());
  const [busyGenerationId, setBusyGenerationId] = useState<string | null>(null);
  const [clearingFailedTasks, setClearingFailedTasks] = useState(false);
  const [error, setError] = useState('');
  const [keepPrompt, setKeepPrompt] = useState(false);

  const clearImages = useCallback(() => {
    setImages((prev) => {
      prev.forEach((img) => URL.revokeObjectURL(img.preview));
      return [];
    });
    setCompressedCache(new Map());
  }, []);

  const currentModel = useMemo(() => {
    return availableModels.find((model) => model.id === selectedModelId) || availableModels[0];
  }, [availableModels, selectedModelId]);

  const hasReferenceInput = images.length > 0 || Boolean(externalReference);

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(() => {
    isActiveRef.current = isActive;
  }, [isActive]);

  useEffect(() => {
    return () => {
      imagesRef.current.forEach((img) => URL.revokeObjectURL(img.preview));
      imagesRef.current = [];
    };
  }, []);

  const modelsCacheRef = useRef<SafeImageModel[] | null>(null);

  // Reload models on tab activation, browser tab focus and a low-frequency
  // poll so admin channel/model toggles reach open user pages quickly.
  useEffect(() => {
    if (!isActive) {
      return;
    }

    const refreshModels = async (isInitial: boolean) => {
      if (isInitial && modelsCacheRef.current) {
        setAvailableModels(modelsCacheRef.current);
        setModelsLoaded(true);
        return;
      }
      try {
        const res = await fetch('/api/image-models', { cache: 'no-store' });
        if (!res.ok) return;

        const data = await res.json();
        const models = data.data?.models || [];
        modelsCacheRef.current = models;
        setAvailableModels(models);

        if (models.length > 0) {
          // Keep the updater pure: the fallback model's default aspect ratio and
          // image size are applied by the model-change effect below.
          setSelectedModelId((prev) => {
            if (prev && models.some((model: SafeImageModel) => model.id === prev)) return prev;
            // fall back to the first model when the current one was disabled
            return models[0].id;
          });
        }
      } catch (err) {
        // keep the stale list on refresh failures; only log on initial load
        if (isInitial) console.error('Failed to load models:', err);
      } finally {
        if (isInitial) setModelsLoaded(true);
      }
    };

    if (!modelsLoaded) {
      void refreshModels(true);
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshModels(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const timer = setInterval(() => {
      if (!document.hidden) void refreshModels(false);
    }, 60000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(timer);
    };
  }, [isActive, modelsLoaded]);

  useEffect(() => {
    if (!isActive) {
      return;
    }

    const loadDailyUsage = async () => {
      try {
        const res = await fetch('/api/user/daily-usage');
        if (!res.ok) return;

        const data = await res.json();
        setDailyUsage(data.data.usage);
        setDailyLimits(data.data.limits);
      } catch (err) {
        console.error('Failed to load daily usage:', err);
      }
    };

    void loadDailyUsage();
  }, [isActive]);

  // appliedModelRef records the model whose defaults were already applied.
  // availableModels is a brand-new array (and new model objects) after every
  // poll / tab-focus refresh, so it must not be used to detect a model switch:
  // doing so reset the user's manually picked aspect ratio and image size.
  const appliedModelRef = useRef<string>('');

  useEffect(() => {
    if (!isActiveRef.current) {
      return;
    }

    const model = availableModels.find((item) => item.id === selectedModelId);
    if (!model) return;

    if (appliedModelRef.current !== model.id) {
      appliedModelRef.current = model.id;
      setAspectRatio(model.defaultAspectRatio);
      if (model.defaultImageSize) {
        setImageSize(model.defaultImageSize);
      }
    }

    if (!model.features.imageToImage) {
      if (images.length > 0) clearImages();
      if (externalReference) onClearExternalReference?.();
    }
  }, [availableModels, clearImages, externalReference, images.length, onClearExternalReference, selectedModelId]);

  useEffect(() => {
    if (!externalReference || images.length === 0) return;
    clearImages();
  }, [clearImages, externalReference, images.length]);

  const handleAddReferenceFiles = useCallback(
    (selectedFiles: File[]) => {
      const nextImages: Array<{ file: File; preview: string }> = [];
      const availableSlots = MAX_REFERENCE_IMAGES - imagesRef.current.length;
      let hasOversizedImage = false;

      for (const file of selectedFiles) {
        if (!file.type.startsWith('image/')) continue;

        if (file.size > 15 * 1024 * 1024) {
          hasOversizedImage = true;
          continue;
        }

        if (nextImages.length >= availableSlots) {
          toast({ title: `\u6700\u591a\u652f\u6301\u4e0a\u4f20 ${MAX_REFERENCE_IMAGES} \u5f20\u53c2\u8003\u56fe` });
          break;
        }

        nextImages.push({
          file,
          preview: URL.createObjectURL(file),
        });
      }

      if (hasOversizedImage) {
        const imageSizeError = 'Image size must be <= 15MB';
        const copy = getGenerationErrorCopy(imageSizeError);
        setError(imageSizeError);
        toast({
          title: copy.title,
          description: `${copy.reason} ${copy.suggestion}`,
          variant: 'destructive',
        });
      }

      if (nextImages.length > 0) {
        setError('');
        onClearExternalReference?.();
        imagesRef.current = [...imagesRef.current, ...nextImages];
        setImages(imagesRef.current);
      }
      return nextImages.length;
    },
    [onClearExternalReference]
  );

  const handleRemoveReferenceImage = useCallback((index: number) => {
    setImages((prev) => {
      const target = prev[index];
      if (!target) return prev;

      URL.revokeObjectURL(target.preview);
      setCompressedCache((current) => {
        const nextCache = new Map(current);
        nextCache.delete(target.file);
        return nextCache;
      });

      return prev.filter((_, itemIndex) => itemIndex !== index);
    });
  }, []);

  const loadRecentGenerations = useCallback(async () => {
    try {
      const recentGenerations = await fetchRecentUserGenerations(embedded ? 12 : 48, embedded ? undefined : 'image');
      setFeedState('ready');
      const imageGenerations = filterGenerationsByKind(recentGenerations, 'image');
      const completedImageGenerations = imageGenerations.filter(
        (generation) =>
          generation.resultUrl &&
          generation.status === 'completed' &&
          isTerminalGenerationStatus(generation.status) &&
          !deletedGenerationIdsRef.current.has(generation.id)
      );
      const failedImageTasks = imageGenerations
        .filter(
          (generation) =>
            isFailedGenerationStatus(generation.status) &&
            !deletedGenerationIdsRef.current.has(generation.id)
        )
        .map(
          (generation) =>
            ({
              ...buildTaskFromGeneration(generation),
              persisted: true,
            }) satisfies Task
        );

      setGenerations((prev) => mergeGenerationsById(prev, completedImageGenerations));
      if (failedImageTasks.length > 0) {
        setTasks((prev) => mergeTasksById(prev, failedImageTasks));
      }
    } catch (err) {
      setFeedState('error');
      console.error('Failed to load recent image generations:', err);
    }
  }, [embedded]);

  const markTaskAsFailed = useCallback((taskId: string, errorMessage: string, persisted = true) => {
    setTasks((prev) =>
      prev.map((task) =>
        task.id === taskId
          ? {
              ...task,
              status: 'failed' as const,
              errorMessage,
              persisted,
            }
          : task
      )
    );
  }, []);

  const keepTaskPendingAfterPollingIssue = useCallback((taskId: string, errorMessage: string) => {
    setTasks((prev) =>
      prev.map((task) =>
        task.id === taskId
          ? {
              ...task,
              status: task.status === 'processing' ? 'processing' : 'pending',
              errorMessage,
              persisted: false,
            }
          : task
      )
    );
  }, []);

  const handleClearFailedTasks = useCallback(async () => {
    if (clearingFailedTasks) return;

    const failedTasks = tasks.filter((task) => isFailedGenerationStatus(task.status));
    if (failedTasks.length === 0) return;

    const confirmed = window.confirm('确认清理当前生成页的错误记录吗？');
    if (!confirmed) return;

    const failedTaskIds = failedTasks
      .filter((task) => task.persisted !== false)
      .map((task) => task.id);
    const localOnlyCount = failedTasks.length - failedTaskIds.length;
    setClearingFailedTasks(true);
    setTasks((prev) => prev.filter((task) => !isFailedGenerationStatus(task.status)));

    try {
      const deletedCount = await deleteGenerationRecords(failedTaskIds);
      const description = [
        deletedCount > 0 ? `已删除 ${deletedCount} 条历史错误记录` : '',
        localOnlyCount > 0 ? `已移除 ${localOnlyCount} 条本地查询错误` : '',
      ]
        .filter(Boolean)
        .join('，') || '没有需要删除的历史错误记录';

      toast({
        title: '错误任务已清理',
        description,
      });
    } catch (err) {
      setTasks((prev) => mergeTasksById(prev, failedTasks));
      toast({
        title: '清理失败',
        description: err instanceof Error ? err.message : '清理错误任务失败',
        variant: 'destructive',
      });
    } finally {
      setClearingFailedTasks(false);
    }
  }, [clearingFailedTasks, tasks]);

  const pollTaskStatus = useCallback(
    async (taskId: string, taskPrompt: string): Promise<void> => {
      if (abortControllersRef.current.has(taskId)) return;

      const controller = new AbortController();
      let shouldResyncAfterPoll = false;
      abortControllersRef.current.set(taskId, controller);

      try {
        await pollGenerationTask({
          taskId,
          taskPrompt,
          taskType: 'image',
          signal: controller.signal,
          onProgress: (payload) => {
            const nextStatus = payload.status === 'processing' ? 'processing' : 'pending';
            setTasks((prev) =>
              prev.map((task) =>
                task.id === taskId
                  ? {
                      ...task,
                      status: nextStatus,
                      progress:
                        typeof payload.progress === 'number'
                          ? payload.progress
                          : task.progress,
                    }
                  : task
              )
            );
          },
          onCompleted: async (generation) => {
            refreshBalance();
            setTasks((prev) => prev.filter((task) => task.id !== taskId));
            if (deletedGenerationIdsRef.current.has(generation.id)) return;
            setGenerations((prev) => mergeGenerationsById(prev, [generation]));
            void loadRecentGenerations();

            toast({
              title: '生成成功',
              description: `消耗 ${generation.cost} 积分`,
            });
          },
          onFailed: async (errorMessage, payload) => {
            if (!payload) {
              keepTaskPendingAfterPollingIssue(taskId, errorMessage);
              shouldResyncAfterPoll = true;
              return;
            }

            refreshBalance();
            markTaskAsFailed(taskId, errorMessage, true);
          },
          onTimeout: async () => {
            keepTaskPendingAfterPollingIssue(
              taskId,
              '任务仍在处理中，请稍后到历史记录查看最终结果。'
            );
            shouldResyncAfterPoll = true;
          },
        });
      } finally {
        abortControllersRef.current.delete(taskId);
        if (shouldResyncAfterPoll) {
          await refreshGenerationFeedRef.current();
        }
      }
    },
    [keepTaskPendingAfterPollingIssue, loadRecentGenerations, markTaskAsFailed, refreshBalance]
  );

  const loadPendingTasks = useCallback(async () => {
    try {
      const imageTasks = filterTasksByKind(
        await fetchPendingGenerationTasks(50),
        'image'
      ).map(
        (task) =>
          ({
            ...task,
            status: task.status === 'processing' ? 'processing' : 'pending',
            progress: typeof task.progress === 'number' ? task.progress : 0,
          }) satisfies Task
      );

      setTasks((prev) => replaceActiveTasks(prev, imageTasks));

      imageTasks.forEach((task) => {
        void pollTaskStatus(task.id, task.prompt);
      });
    } catch (err) {
      console.error('Failed to load pending image tasks:', err);
    }
  }, [pollTaskStatus]);

  const refreshGenerationFeed = useCallback(async () => {
    await Promise.allSettled([loadRecentGenerations(), loadPendingTasks()]);
  }, [loadPendingTasks, loadRecentGenerations]);

  useEffect(() => {
    refreshGenerationFeedRef.current = refreshGenerationFeed;
  }, [refreshGenerationFeed]);

  useEffect(() => {
    const abortControllers = abortControllersRef.current;
    if (!isActive) {
      abortControllers.forEach((controller) => controller.abort());
      abortControllers.clear();
      return;
    }

    const handleWindowFocus = () => {
      void refreshGenerationFeed();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshGenerationFeed();
      }
    };

    void refreshGenerationFeed();
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      abortControllers.forEach((controller) => controller.abort());
      abortControllers.clear();
    };
  }, [isActive, refreshGenerationFeed]);

  const handleRemoveTask = useCallback(async (taskId: string) => {
    const controller = abortControllersRef.current.get(taskId);
    if (controller) {
      controller.abort();
      abortControllersRef.current.delete(taskId);
    }

    try {
      await fetch(`/api/user/tasks/${taskId}`, { method: 'DELETE' });
    } catch (err) {
      console.error('取消任务请求失败:', err);
    }

    setTasks((prev) => prev.filter((task) => task.id !== taskId));
  }, []);

  const handleRemoveGeneration = useCallback(
    async (generation: Generation) => {
      if (busyGenerationId) return;

      const confirmed = window.confirm('确认删除这条已生成记录吗？删除后将无法在当前站点继续访问该作品。');
      if (!confirmed) return;

      setBusyGenerationId(generation.id);
      deletedGenerationIdsRef.current.add(generation.id);
      setGenerations((prev) => prev.filter((item) => item.id !== generation.id));

      try {
        await deleteGenerationRecord(generation.id);
        if (externalReference?.generationId === generation.id) {
          onClearExternalReference?.();
        }
        onGenerationDeleted?.(generation.id);
        toast({ title: '作品已删除' });
      } catch (err) {
        deletedGenerationIdsRef.current.delete(generation.id);
        setGenerations((prev) => mergeGenerationsById(prev, [generation]));
        toast({
          title: '删除失败',
          description: err instanceof Error ? err.message : '删除作品失败',
          variant: 'destructive',
        });
      } finally {
        setBusyGenerationId(null);
      }
    },
    [busyGenerationId, externalReference?.generationId, onClearExternalReference, onGenerationDeleted]
  );

  const handleReuseCompletedGeneration = useCallback(
    (generation: Generation, target: 'image' | 'video') => {
      if (!embedded && target === 'image' && !currentModel?.features.imageToImage) {
        const compatible = availableModels.find((model) => model.features.imageToImage);
        if (!compatible) {
          toast({ title: '\u6682\u65e0\u652f\u6301\u53c2\u8003\u56fe\u7684\u6a21\u578b' });
          return;
        }
        setSelectedModelId(compatible.id);
        toast({ title: '\u5df2\u5207\u6362\u81f3\u652f\u6301\u53c2\u8003\u56fe\u7684\u6a21\u578b', description: compatible.name });
      }
      if (onReuseGeneration) {
        onReuseGeneration(generation, target);
        return;
      }

      router.push(`/${target}?referenceId=${encodeURIComponent(generation.id)}`);
    },
    [availableModels, currentModel, embedded, onReuseGeneration, router]
  );

  const isImageLimitReached =
    dailyLimits.imageLimit > 0 && dailyUsage.imageCount >= dailyLimits.imageLimit;

  const validateInput = (): string | null => {
    if (!currentModel) return '请选择模型';

    if (isImageLimitReached) {
      return `今日图像生成次数已达上限 (${dailyLimits.imageLimit} 次)`;
    }

    if (currentModel.requiresReferenceImage && !hasReferenceInput) {
      return '请上传参考图';
    }

    if (!prompt.trim() && !currentModel.allowEmptyPrompt) {
      return '当前模型必须填写提示词，不能只上传参考图';
    }

    if (!prompt.trim() && !hasReferenceInput) {
      return '请输入提示词或上传参考图';
    }

    return null;
  };

  const compressImagesIfNeeded = async (): Promise<Array<{ mimeType: string; data: string }>> => {
    if (images.length === 0) return [];

    setCompressing(true);
    setError('');

    try {
      const compressedImages = [];

      for (const img of images) {
        let base64 = compressedCache.get(img.file);

        if (!base64) {
          const compressedFile = await compressImageToWebP(img.file);
          base64 = await fileToBase64(compressedFile);
          setCompressedCache((prev) => new Map(prev).set(img.file, base64!));
        }

        compressedImages.push({
          mimeType: 'image/jpeg',
          data: `data:image/jpeg;base64,${base64}`,
        });
      }

      return compressedImages;
    } finally {
      setCompressing(false);
    }
  };

  const submitSingleTask = async (
    taskPrompt: string,
    compressedImages: Array<{ mimeType: string; data: string }> | undefined,
    clientRequestId: string
  ) => {
    if (!currentModel) throw new Error('请选择模型');

    const res = await fetchGenerationSubmit('/api/generate/image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        modelId: currentModel.id,
        prompt: taskPrompt,
        aspectRatio,
        imageSize: currentModel.features.imageSize ? imageSize : undefined,
        quality: resolveImageQuality(currentModel, quality),
        images: compressedImages || [],
        referenceImageUrl: externalReference?.sourceUrl,
        clientRequestId,
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || '生成失败');
    }

    const newTask: Task = {
      id: data.data.id,
      prompt: taskPrompt,
      type: data.data.type || 'image',
      status: 'pending',
      createdAt: data.data.createdAt ?? Date.now(),
    };

    setTasks((prev) =>
      prev.some((task) => task.id === newTask.id) ? prev : [newTask, ...prev]
    );
    refreshBalance();
    void pollTaskStatus(data.data.id, taskPrompt);

    return data.data.id;
  };

  const createClientRequestId = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  };

  const getSubmissionFailureMessage = (result: PromiseRejectedResult) => {
    return result.reason instanceof Error ? result.reason.message : '生成失败';
  };

  const handleGenerate = async () => {
    if (submissionLockRef.current) return;

    const validationError = validateInput();
    if (validationError) {
      setError(validationError);
      return;
    }

    if (!checkBalance(currentModel?.costPerGeneration ?? 0)) return;
    submissionLockRef.current = true;
    setError('');
    setSubmitting(true);

    const taskPrompt = prompt.trim();

    try {
      const compressedImages = await compressImagesIfNeeded();
      await submitSingleTask(taskPrompt, compressedImages, createClientRequestId());

      toast({
        title: '任务已提交',
        description: '任务已加入队列，可继续提交新任务',
      });

      setDailyUsage((prev) => ({ ...prev, imageCount: prev.imageCount + 1 }));

      if (!keepPrompt) {
        setPrompt('');
        clearImages();
        onClearExternalReference?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '图片生成失败，请稍后重试');
    } finally {
      submissionLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleGachaMode = async () => {
    if (submissionLockRef.current) return;

    const validationError = validateInput();
    if (validationError) {
      setError(validationError);
      return;
    }

    if (!checkBalance((currentModel?.costPerGeneration ?? 0) * 3)) return;
    submissionLockRef.current = true;
    setError('');
    setSubmitting(true);

    const taskPrompt = prompt.trim();

    try {
      const compressedImages = await compressImagesIfNeeded();
      const batchRequestId = createClientRequestId();
      const results = await Promise.allSettled(
        Array.from({ length: 3 }, (_, index) =>
          submitSingleTask(taskPrompt, compressedImages, `${batchRequestId}-${index}`)
        )
      );
      const successfulCount = results.filter((result) => result.status === 'fulfilled').length;
      const failedResult = results.find(
        (result): result is PromiseRejectedResult => result.status === 'rejected'
      );

      if (successfulCount === 0) {
        throw new Error(failedResult ? getSubmissionFailureMessage(failedResult) : '生成失败');
      }

      toast({
        title: successfulCount === 3 ? '已提交 3 个任务' : `已提交 ${successfulCount} / 3 个任务`,
        description:
          successfulCount === 3
            ? '抽卡模式启动，等待结果中...'
            : failedResult
              ? getSubmissionFailureMessage(failedResult)
              : '部分任务提交失败，请稍后重试',
      });

      setDailyUsage((prev) => ({ ...prev, imageCount: prev.imageCount + successfulCount }));

      if (successfulCount === 3 && !keepPrompt) {
        setPrompt('');
        clearImages();
        onClearExternalReference?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '图片生成失败，请稍后重试');
    } finally {
      submissionLockRef.current = false;
      setSubmitting(false);
    }
  };

  const getCurrentResolutionDisplay = () => {
    if (!currentModel) return '';
    return getImageResolution(currentModel, aspectRatio, imageSize);
  };

  const galleryProps = {
    generations,
    tasks,
    onRemoveTask: handleRemoveTask,
    onClearFailedTasks: handleClearFailedTasks,
    onRemoveGeneration: handleRemoveGeneration,
    onReuseGeneration: handleReuseCompletedGeneration,
    busyGenerationId,
    clearingFailedTasks,
  };

  const remix = useCallback((item: HistoryDraft) => {
    if (submitting || compressing) return;
    const { params } = item;
    const model = availableModels.find((entry) => entry.id === params.modelId) ?? currentModel;
    if (model) {
      appliedModelRef.current = model.id;
      setSelectedModelId(model.id);
      setAspectRatio(params.aspectRatio && model.aspectRatios.includes(params.aspectRatio)
        ? params.aspectRatio : model.defaultAspectRatio);
      setImageSize(params.imageSize && model.imageSizes?.includes(params.imageSize)
        ? params.imageSize : model.defaultImageSize || '1K');
      setQuality(resolveImageQuality(model, params.quality || DEFAULT_IMAGE_QUALITY) ?? DEFAULT_IMAGE_QUALITY);
    }
    setPrompt(item.prompt);
    setQuantity('1');
    setError('');
    promptRef.current?.focus();
  }, [availableModels, currentModel, submitting, compressing]);

  useEffect(() => {
    if (embedded || !currentModel) return;
    const draft = takeRemix();
    if (draft) {
      remix(draft);
      const missing = draft.params.modelId && !availableModels.some(model => model.id === draft.params.modelId);
      toast({ title: missing ? '\u539f\u6a21\u578b\u4e0d\u53ef\u7528\uff0c\u5df2\u8f7d\u5165\u63d0\u793a\u8bcd\u548c\u53ef\u7528\u53c2\u6570' : '\u5df2\u8f7d\u5165\u63d0\u793a\u8bcd\u548c\u53ef\u7528\u53c2\u6570', description: '\u5982\u9700\u53c2\u8003\u56fe\uff0c\u8bf7\u91cd\u65b0\u9009\u62e9\u3002' });
    }
  }, [embedded, availableModels, currentModel, remix]);

  if (!embedded) {
    const count = siteConfig.gachaEnabled && quantity === '3' ? 3 : 1;
    const busy = submitting || compressing;
    const qualityOptions = getQualityOptions(currentModel);
    const limit = dailyLimits.imageLimit;
    const overLimit = limit > 0 && dailyUsage.imageCount + count > limit;

    return (
      <div ref={pageRef} className={styles.studio}>
        <ResultGallery {...galleryProps} onRemix={remix} feedState={feedState} />
        <div className={styles.fade} />
        <div className={styles.dock} ref={dockRef}>
          {(error || overLimit || (modelsLoaded && !currentModel)) && (
            <div className={styles.warning} role="alert">
              {error ? <GenerationErrorAlert error={error} compact /> :
                !currentModel ? '\u6682\u65e0\u53ef\u7528\u7684\u56fe\u7247\u6a21\u578b' :
                isImageLimitReached ? '\u4eca\u65e5\u751f\u6210\u6b21\u6570\u5df2\u8fbe\u4e0a\u9650' : '\u4eca\u65e5\u5269\u4f59\u989d\u5ea6\u4e0d\u8db3\uff0c\u8bf7\u9009\u62e9\u5355\u5f20\u751f\u6210'}
              {error && <button onClick={() => setError('')}>{'\u5173\u95ed'}</button>}
            </div>
          )}
          <div className={styles.prompt}>
            {currentModel?.features.imageToImage && (
              <ReferenceImageInput
                pickerId="studio-reference-picker"
                panelClassName={styles.referencePanel}
                images={images}
                externalReference={externalReference}
                emptyLabel={'\u6dfb\u52a0\u53c2\u8003\u56fe'}
                onAddFiles={handleAddReferenceFiles}
                onRemoveImage={handleRemoveReferenceImage}
                onClearExternalReference={onClearExternalReference}
              />
            )}
            <textarea
              ref={promptRef}
              aria-label={'\u521b\u4f5c\u63d0\u793a\u8bcd'}
              rows={2}
              placeholder={'\u63cf\u8ff0\u4f60\u60f3\u751f\u6210\u7684\u753b\u9762\uff0c\u8bd5\u8bd5\u4e3b\u4f53\u3001\u573a\u666f\u3001\u5149\u7ebf\u548c\u98ce\u683c...'}
              value={prompt}
              disabled={busy}
              onChange={(e) => { setPrompt(e.target.value); setError(''); }}
            />
            {limit > 0 && <span>{'\u4eca\u65e5 '}{dailyUsage.imageCount} / {limit}</span>}
          </div>
          <div className={styles.controls}>
            <div className={styles.options}>
              <StudioOption
                icon={Aperture}
                visibleRows={15}
                label={'\u6a21\u578b'}
                value={currentModel?.id || ''}
                options={availableModels.map((model) => ({
                  value: model.id, label: model.name, description: model.description, highlight: model.highlight,
                }))}
                onChange={setSelectedModelId}
              />
              {currentModel?.features.imageToImage && (
                <button className={styles.pill} onClick={() => document.getElementById('studio-reference-picker')?.click()}>
                  <ImagePlus size={17} />{'\u53c2\u8003\u56fe'}{hasReferenceInput && (images.length || 1)}
                </button>
              )}
              {currentModel && (
                <StudioOption icon={Ratio} label={'\u6bd4\u4f8b'} value={aspectRatio} options={currentModel.aspectRatios} onChange={setAspectRatio} />
              )}
              {currentModel?.features.imageSize && !!currentModel.imageSizes?.length && (
                <StudioOption icon={Scan} label={'\u5206\u8fa8\u7387'} value={imageSize} options={currentModel.imageSizes} onChange={setImageSize} />
              )}
              <StudioOption
                icon={Layers}
                label={'\u751f\u6210\u6570\u91cf'}
                value={String(count)}
                options={(siteConfig.gachaEnabled ? ['1', '3'] : ['1']).map((value) => ({ value, label: value + ' \u5f20' }))}
                onChange={setQuantity}
              />
              <button
                ref={advancedButton}
                className={styles.pill}
                onClick={() => setAdvanced(!advanced)}
                aria-expanded={advanced}
                aria-controls={advanced ? 'studio-advanced' : undefined}
              >
                <SlidersHorizontal size={17} /><span>{'\u9ad8\u7ea7\u8bbe\u7f6e'}</span>
              </button>
            </div>
            <button
              className={styles.generate}
              disabled={!currentModel || busy || overLimit}
              onClick={count === 3 ? handleGachaMode : handleGenerate}
            >
              {busy ? <Loader2 size={20} className="animate-spin" /> : <Sparkles size={20} />}
              {compressing ? '\u5904\u7406\u56fe\u7247\u4e2d' : submitting ? '\u63d0\u4ea4\u4e2d' : '\u7acb\u5373\u751f\u6210'}
              {currentModel && (
                <span title={'\u9884\u8ba1\u6d88\u8017\u79ef\u5206'}><Coins size={16} />{formatBalance(currentModel.costPerGeneration * count)}</span>
              )}
            </button>
          </div>
          {advanced && (
            <div id="studio-advanced" ref={advancedPanel} className={styles.advanced}>
              {getCurrentResolutionDisplay() && <span>{getCurrentResolutionDisplay()}</span>}
              {!!qualityOptions.length && (
                <StudioOption
                  icon={SlidersHorizontal}
                  label={'\u753b\u8d28'}
                  value={resolveImageQuality(currentModel, quality) || quality}
                  options={qualityOptions.map((option) => ({ ...option, label: '\u753b\u8d28 ' + option.label }))}
                  onChange={setQuality}
                />
              )}
              <InlineToggle checked={keepPrompt} onCheckedChange={setKeepPrompt} label={'\u4fdd\u7559\u8f93\u5165'} />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={pageRef}
      className="flex w-full flex-col [--prompt-height:100px] lg:h-[calc(var(--page-height)-100px+var(--prompt-growth,0px))]"
    >

      {embedded && dailyLimits.imageLimit > 0 && (
        <div className="mb-4 flex justify-end">
          <div
            className={cn(
              'px-3 py-1.5 rounded-lg border text-xs',
              isImageLimitReached
                ? 'bg-red-500/10 border-red-500/30 text-red-800 dark:text-red-400'
                : 'bg-card/60 border-border/70 text-foreground/60'
            )}
          >
            今日: {dailyUsage.imageCount} / {dailyLimits.imageLimit}
          </div>
        </div>
      )}

      {modelsLoaded && availableModels.length === 0 && (
        <div className="p-4 bg-yellow-500/10 border border-yellow-500/30 rounded-xl flex items-center gap-3 mb-4 shrink-0">
          <AlertCircle className="w-5 h-5 text-yellow-400 flex-shrink-0" />
          <p className="text-sm text-yellow-200">所有图像生成渠道已被管理员禁用</p>
        </div>
      )}

      {isImageLimitReached && (
        <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl flex items-center gap-3 mb-4 shrink-0">
          <AlertCircle className="w-5 h-5 text-red-800 dark:text-red-400 flex-shrink-0" />
          <p className="text-sm text-red-800 dark:text-red-300">今日图像生成次数已达上限，请明天再试</p>
        </div>
      )}

      <div
        className={cn(
          'surface order-2 shrink-0 overflow-visible mt-4',
          embedded && 'min-h-[15rem]',
          (availableModels.length === 0 || isImageLimitReached) && 'opacity-50 pointer-events-none'
        )}
      >
        {embedded && (
          <div className="border-b border-border/70 px-3 py-3">
            {createModeSwitcher ?? (
              <div className="flex items-center gap-2 px-1 text-sm font-medium text-foreground">
                <ImageIcon className="w-4 h-4" />
                <span>图片创作</span>
              </div>
            )}
          </div>
        )}
        <div className="p-4">
          <div className="flex flex-col sm:flex-row gap-4 mb-4">
            {currentModel?.features.imageToImage && (
              <div className="flex justify-start">
                <ReferenceImageInput
                  images={images}
                  externalReference={externalReference}
                  emptyLabel={`\u53c2\u8003\u56fe (\u6700\u591a${MAX_REFERENCE_IMAGES}\u5f20)`}
                  externalBadge="生成结果"
                  onAddFiles={handleAddReferenceFiles}
                  onRemoveImage={handleRemoveReferenceImage}
                  onClearExternalReference={onClearExternalReference}
                />
              </div>
            )}

            <div className="flex-1 relative">
              <textarea
                ref={promptRef}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="描述你想要生成的图像..."
                className="w-full h-[var(--prompt-height)] min-h-20 px-3 py-2 bg-input/70 border border-border/70 text-foreground rounded-lg resize-y text-sm focus:outline-none focus:border-border focus:ring-2 focus:ring-ring/30"
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between w-full">
            {/* Left Parameter Group */}
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
              <div className="w-full sm:w-[220px] flex-shrink-0">
                <CustomSelect
                  value={selectedModelId}
                  visibleRows={15}
                  onValueChange={setSelectedModelId}
                  options={availableModels.map((model) => ({
                    value: model.id,
                    label: model.name,
                    description: model.description,
                    highlight: model.highlight,
                  }))}
                  placeholder="选择模型"
                />
              </div>

              {currentModel?.features.imageSize && currentModel.imageSizes && (
                <div className="w-[calc(50%-0.32rem)] sm:w-[100px] flex-initial">
                  <CustomSelect
                    value={imageSize}
                    onValueChange={setImageSize}
                    options={currentModel.imageSizes.map((size) => ({
                      value: size,
                      label: size,
                    }))}
                    placeholder="分辨率"
                  />
                </div>
              )}

              {currentModel && (
                <div className="w-[calc(50%-0.32rem)] sm:w-[100px] flex-initial">
                  <CustomSelect
                    value={aspectRatio}
                    onValueChange={setAspectRatio}
                    options={currentModel.aspectRatios.map((ratio) => ({
                      value: ratio,
                      label: ratio,
                    }))}
                    placeholder="比例"
                  />
                </div>
              )}

              {currentModel && getCurrentResolutionDisplay() && (
                <div className="inline-flex h-9 items-center justify-center px-2.5 rounded-lg border border-border/40 bg-card/30 text-foreground/50 text-[11px] font-mono whitespace-nowrap shadow-sm backdrop-blur-sm">
                  {getCurrentResolutionDisplay()}
                </div>
              )}

              <div className="hidden sm:block h-4 w-px bg-border/40" />

              {(() => {
                if (!currentModel) return null;
                const available = getQualityOptions(currentModel);
                if (available.length === 0) return null;
                const safeValue = resolveImageQuality(currentModel, quality) ?? quality;
                if (safeValue !== quality) {
                  queueMicrotask(() => setQuality(safeValue));
                }
                return (
                  <div className="flex items-center gap-1.5 h-9">
                    <span className="text-xs text-foreground/50 whitespace-nowrap">质量</span>
                    <div className="w-[68px]">
                      <CustomSelect
                        value={safeValue}
                        onValueChange={setQuality}
                        options={available}
                        placeholder="画质"
                      />
                    </div>
                  </div>
                );
              })()}

              <InlineToggle
                checked={keepPrompt}
                onCheckedChange={setKeepPrompt}
                label="保留输入"
              />

              {error && (
                <GenerationErrorAlert error={error} compact className="max-w-xl" />
              )}
            </div>

            {/* Right Action Group */}
            <div className="flex items-center gap-2 shrink-0 justify-end w-full lg:w-auto">
              {siteConfig.gachaEnabled && (
                <button
                  onClick={handleGachaMode}
                  disabled={submitting || compressing}
                  className={cn(
                    'inline-flex h-9 items-center gap-2 rounded-lg border px-3.5 text-xs font-medium transition-all',
                    submitting || compressing
                      ? 'cursor-not-allowed border-border/70 bg-card/50 text-foreground/40'
                      : 'border-amber-500/30 bg-amber-500/12 text-amber-200 hover:bg-amber-500/18'
                  )}
                  title="一次性提交 3 个相同参数的任务"
                >
                  {compressing || submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Dices className="w-4 h-4" />
                  )}
                  <span>抽卡 x3</span>
                </button>
              )}

              <button
                onClick={handleGenerate}
                disabled={submitting || compressing}
                className={cn(
                  'inline-flex h-9 items-center justify-center gap-2 px-5 rounded-lg font-medium text-sm transition-all',
                  submitting || compressing
                    ? 'bg-card/60 text-foreground/40 cursor-not-allowed'
                    : 'bg-gradient-to-r from-sky-500 to-emerald-500 text-white hover:opacity-90'
                )}
              >
                {submitting || compressing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{compressing ? '处理图片中...' : '提交中...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>立即生成</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="order-1 lg:min-h-48 lg:flex-1 lg:overflow-hidden">
        <ResultGallery {...galleryProps} />
      </div>
    </div>
  );
}

export default function ImagePage() {
  return <ImageGenerationPage />;
}
