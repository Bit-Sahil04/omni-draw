(function() {
  // --- UI Elements ---
  const elImageUploadInput = document.getElementById('image-upload-input');
  const elImageUploadPromptInput = document.getElementById('image-upload-prompt-input');
  const elCanvasDropzone = document.getElementById('canvas-dropzone');
  const elUploadPrompt = document.getElementById('upload-prompt');
  const elCanvasContainer = document.getElementById('canvas-container');
  const elDrawingCanvas = document.getElementById('drawing-canvas');
  
  const elBtnUndo = document.getElementById('btn-undo');
  const elBtnRedo = document.getElementById('btn-redo');
  const elBtnClear = document.getElementById('btn-clear');
  const elBtnDeleteImage = document.getElementById('btn-delete-image');
  const elToggleFrustumLines = document.getElementById('toggle-frustum-lines');
  const elBtnCopy = document.getElementById('btn-copy');
  const elBtnDownload = document.getElementById('btn-download');
  
  const elToolPencil = document.getElementById('tool-pencil');
  const elToolEraser = document.getElementById('tool-eraser');
  const elInputStrokeWidth = document.getElementById('input-stroke-width');
  const elLabelStrokeWidth = document.getElementById('label-stroke-width');
  const elInputArrowSize = document.getElementById('input-arrow-size');
  const elLabelArrowSize = document.getElementById('label-arrow-size');
  
  const elInputSpawnDist = document.getElementById('input-spawn-dist');
  const elLabelSpawnDist = document.getElementById('label-spawn-dist');
  const elCheckboxAutoSpawn = document.getElementById('checkbox-auto-spawn');
  const elBtnSpawnManual = document.getElementById('btn-spawn-manual');
  
  const elStatPaths = document.getElementById('stat-paths');
  const elStatFrustums = document.getElementById('stat-frustums');
  
  const elPencilPalette = document.getElementById('pencil-palette');
  const elPencilCustomColor = document.getElementById('pencil-custom-color');
  const elFrustumPalette = document.getElementById('frustum-palette');
  const elFrustumCustomColor = document.getElementById('frustum-custom-color');
  const elMergeToast = document.getElementById('merge-toast');

  // --- Canvas Context ---
  const ctx = elDrawingCanvas.getContext('2d');

  // --- State Variables ---
  let backgroundImage = null;
  let strokes = []; // Array of strokes: { id, points: [{x, y}], color, width, frustums: [{ id, anchorIndex, angle, isCustomAngle, color }] }
  let undoStack = [];
  let redoStack = [];
  
  let currentTool = 'pencil'; // 'pencil' | 'eraser'
  let activePencilColor = '#ff3366';
  let activeFrustumColor = '#00d2ff';
  let strokeWidth = 4;
  let arrowheadSize = 10;
  
  let autoSpawnEnabled = true;
  let autoSpawnDistance = 120; // pixels
  let showFrustumLines = true;
  
  let isDrawing = false;
  let currentStroke = null;
  let distanceSinceLastFrustum = 0;
  
  let activeDrag = null; // { strokeId, frustumIndex, startMouseAngle, originalAngle }
  let hoveredFrustum = null; // { strokeId, frustumIndex, type: 'handle'|'body' }
  let hoveredIntersection = null; // { strokeId, pairIndex, x, y }
  let nearbyIntersectionCandidate = null; // { strokeId, pairIndex, x, y }
  let isErasing = false;
  let hasErasedAnything = false;
  const ERASER_RADIUS = 18; // pixels

  // --- Initialize Application ---
  function init() {
    setupEventListeners();
    updateStats();
  }

  // --- Event Listeners Setup ---
  function setupEventListeners() {
    // Image Loading
    elImageUploadInput.addEventListener('change', handleFileSelect);
    elImageUploadPromptInput.addEventListener('change', handleFileSelect);
    
    elCanvasDropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      elCanvasDropzone.classList.add('drag-over');
    });
    elCanvasDropzone.addEventListener('dragleave', () => {
      elCanvasDropzone.classList.remove('drag-over');
    });
    elCanvasDropzone.addEventListener('drop', handleDrop);
    
    document.addEventListener('paste', handlePaste);

    // Canvas Events
    elDrawingCanvas.addEventListener('mousedown', handleCanvasMouseDown);
    elDrawingCanvas.addEventListener('mousemove', handleCanvasMouseMove);
    window.addEventListener('mouseup', handleCanvasMouseUp);

    // Touch Support for Drawing
    elDrawingCanvas.addEventListener('touchstart', handleCanvasTouchStart, { passive: false });
    elDrawingCanvas.addEventListener('touchmove', handleCanvasTouchMove, { passive: false });
    window.addEventListener('touchend', handleCanvasTouchEnd);

    // Controls & Settings
    elToolPencil.addEventListener('click', () => setTool('pencil'));
    elToolEraser.addEventListener('click', () => setTool('eraser'));
    
    elInputStrokeWidth.addEventListener('input', (e) => {
      strokeWidth = parseInt(e.target.value, 10);
      elLabelStrokeWidth.textContent = `${strokeWidth}px`;
    });

    elInputArrowSize.addEventListener('input', (e) => {
      arrowheadSize = parseInt(e.target.value, 10);
      elLabelArrowSize.textContent = `${arrowheadSize}px`;
      if (strokes.length > 0) {
        strokes[strokes.length - 1].arrowheadSize = arrowheadSize;
      }
      redraw();
    });

    elInputSpawnDist.addEventListener('input', (e) => {
      autoSpawnDistance = parseInt(e.target.value, 10);
      elLabelSpawnDist.textContent = `${autoSpawnDistance}px`;
    });

    elCheckboxAutoSpawn.addEventListener('change', (e) => {
      autoSpawnEnabled = e.target.checked;
    });

    elToggleFrustumLines.addEventListener('change', (e) => {
      showFrustumLines = e.target.checked;
      redraw();
    });

    // History Buttons
    elBtnUndo.addEventListener('click', undo);
    elBtnRedo.addEventListener('click', redo);
    elBtnClear.addEventListener('click', clearCanvas);
    elBtnDeleteImage.addEventListener('click', deleteImage);
    
    // Copy & Download
    elBtnCopy.addEventListener('click', copyToClipboard);
    elBtnDownload.addEventListener('click', downloadCanvasImage);

    // Manual Frustum Spawning
    elBtnSpawnManual.addEventListener('click', spawnFrustumAtEnd);

    // Custom Color Palette Selectors
    setupColorPalette(elPencilPalette, elPencilCustomColor, (color) => {
      activePencilColor = color;
    });
    setupColorPalette(elFrustumPalette, elFrustumCustomColor, (color) => {
      activeFrustumColor = color;
    });

    // Keyboard Shortcuts
    document.addEventListener('keydown', handleKeyDown);
  }

  // --- Custom Palette Handling ---
  function setupColorPalette(paletteContainer, customInput, onColorChange) {
    const swatches = paletteContainer.querySelectorAll('.color-swatch');
    const customIndicator = paletteContainer.querySelector('.custom-color-indicator');

    swatches.forEach(swatch => {
      swatch.addEventListener('click', () => {
        // Deactivate others
        paletteContainer.querySelector('.color-swatch.active')?.classList.remove('active');
        swatch.classList.add('active');
        customInput.parentElement.classList.remove('active-wrapper');
        
        const color = swatch.dataset.color;
        onColorChange(color);
      });
    });

    customInput.addEventListener('input', (e) => {
      paletteContainer.querySelector('.color-swatch.active')?.classList.remove('active');
      customInput.parentElement.classList.add('active-wrapper');
      customIndicator.style.backgroundColor = e.target.value;
      onColorChange(e.target.value);
    });

    // Set initial custom background
    customIndicator.style.backgroundColor = customInput.value;
  }

  // --- Image Upload Helpers ---
  function handleFileSelect(e) {
    const file = e.target.files[0];
    if (file) loadImageFromFile(file);
  }

  function handleDrop(e) {
    e.preventDefault();
    elCanvasDropzone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) {
      loadImageFromFile(file);
    }
  }

  function handlePaste(e) {
    const items = (e.clipboardData || e.originalEvent.clipboardData).items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const file = items[i].getAsFile();
        loadImageFromFile(file);
        break;
      }
    }
  }

  function loadImageFromFile(file) {
    const reader = new FileReader();
    reader.onload = function(event) {
      const img = new Image();
      img.onload = function() {
        backgroundImage = img;
        
        // Setup canvas size
        elDrawingCanvas.width = img.naturalWidth;
        elDrawingCanvas.height = img.naturalHeight;
        
        // UI layout transition
        elUploadPrompt.style.display = 'none';
        elCanvasContainer.style.display = 'inline-block';
        
        // Enable basic actions
        elBtnClear.disabled = false;
        elBtnDeleteImage.disabled = false;
        elBtnCopy.disabled = false;
        elBtnDownload.disabled = false;
        
        // Reset state & Redraw
        strokes = [];
        undoStack = [];
        redoStack = [];
        updateHistoryButtons();
        updateStats();
        redraw();
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  }

  // --- Tool Switching ---
  function setTool(tool) {
    currentTool = tool;
    elToolPencil.classList.toggle('active', tool === 'pencil');
    elToolEraser.classList.toggle('active', tool === 'eraser');
    
    if (tool === 'eraser') {
      elDrawingCanvas.style.cursor = 'cell';
    } else {
      elDrawingCanvas.style.cursor = 'crosshair';
    }
  }

  // --- Drawing / Event Coordinate Math ---
  function getCanvasCoords(e) {
    const rect = elDrawingCanvas.getBoundingClientRect();
    const scaleX = elDrawingCanvas.width / rect.width;
    const scaleY = elDrawingCanvas.height / rect.height;
    
    // Support Touch
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  }

  // --- Canvas Mouse Handlers ---
  function handleCanvasMouseDown(e) {
    if (!backgroundImage) return;
    const coords = getCanvasCoords(e);

    // 1. Check if user clicked a ray intersection point
    if (currentTool === 'pencil' && showFrustumLines && hoveredIntersection) {
      saveHistoryState();
      activeDrag = {
        type: 'intersection',
        strokeId: hoveredIntersection.strokeId,
        pairIndex: hoveredIntersection.pairIndex
      };
      document.body.style.userSelect = 'none';
      return;
    }

    // 2. Check if user clicked a rotation handle / frustum shape
    if (currentTool === 'pencil' && hoveredFrustum) {
      const stroke = strokes.find(s => s.id === hoveredFrustum.strokeId);
      if (stroke) {
        const frustum = stroke.frustums[hoveredFrustum.frustumIndex];
        const anchor = stroke.points[frustum.anchorIndex];
        const mouseAngle = Math.atan2(coords.y - anchor.y, coords.x - anchor.x);
        
        saveHistoryState();
        activeDrag = {
          strokeId: stroke.id,
          frustumIndex: hoveredFrustum.frustumIndex,
          startMouseAngle: mouseAngle,
          originalAngle: frustum.angle
        };
        document.body.style.userSelect = 'none'; // prevent text selection
        return;
      }
    }

    // 2. Eraser Mode
    if (currentTool === 'eraser') {
      saveHistoryState();
      isErasing = true;
      hasErasedAnything = false;
      eraseStrokesAt(coords);
      return;
    }

    // 3. Regular Pencil drawing mode
    saveHistoryState();
    isDrawing = true;
    currentStroke = {
      id: Math.random().toString(36).substr(2, 9),
      points: [coords],
      color: activePencilColor,
      width: strokeWidth,
      arrowheadSize: arrowheadSize,
      frustums: []
    };
    strokes.push(currentStroke);
    distanceSinceLastFrustum = 0;

    // Spawn initial frustum at origin of stroke (Disabled)
    // spawnFrustumOnStroke(currentStroke, 0);
    updateStats();
    redraw();
  }

  function handleCanvasMouseMove(e) {
    if (!backgroundImage) return;
    const coords = getCanvasCoords(e);

    // Case 1: Drag active
    if (activeDrag) {
      const stroke = strokes.find(s => s.id === activeDrag.strokeId);
      if (stroke) {
        if (activeDrag.type === 'intersection') {
          // Dragging an intersection point!
          const f1 = stroke.frustums[activeDrag.pairIndex];
          const f2 = stroke.frustums[activeDrag.pairIndex + 1];
          const p1 = stroke.points[f1.anchorIndex];
          const p2 = stroke.points[f2.anchorIndex];
          
          f1.angle = Math.atan2(coords.y - p1.y, coords.x - p1.x);
          f2.angle = Math.atan2(coords.y - p2.y, coords.x - p2.x);
          f1.isCustomAngle = true;
          f2.isCustomAngle = true;
          
          // Check for nearby intersections to merge with
          nearbyIntersectionCandidate = findNearbyIntersection(activeDrag.strokeId, activeDrag.pairIndex, coords);
          if (nearbyIntersectionCandidate) {
            elMergeToast.classList.add('show');
          } else {
            elMergeToast.classList.remove('show');
          }
          
          recomputeDefaultFrustumAngles(stroke);
          redraw();
        } else {
          // Dragging a frustum rotation handle
          const frustum = stroke.frustums[activeDrag.frustumIndex];
          const anchor = stroke.points[frustum.anchorIndex];
          const currentMouseAngle = Math.atan2(coords.y - anchor.y, coords.x - anchor.x);
          const delta = currentMouseAngle - activeDrag.startMouseAngle;
          
          frustum.angle = activeDrag.originalAngle + delta;
          frustum.isCustomAngle = true;
          
          // Cascade angle updates to child frustums that are NOT manually rotated
          recomputeDefaultFrustumAngles(stroke);
          redraw();
        }
      }
      return;
    }

    // Case 2: Eraser Mode active
    if (isErasing) {
      eraseStrokesAt(coords);
      return;
    }

    // Case 3: Drawing Mode active
    if (isDrawing && currentStroke) {
      const lastPoint = currentStroke.points[currentStroke.points.length - 1];
      const dist = Math.hypot(coords.x - lastPoint.x, coords.y - lastPoint.y);
      
      // Avoid drawing duplicate identical points
      if (dist > 1.5) {
        currentStroke.points.push(coords);
        distanceSinceLastFrustum += dist;

        // (Disabled auto-spawn frustums)
        // if (autoSpawnEnabled && distanceSinceLastFrustum >= autoSpawnDistance) {
        //   spawnFrustumOnStroke(currentStroke, currentStroke.points.length - 1);
        //   distanceSinceLastFrustum = 0;
        // }
        redraw();
      }
      return;
    }

    // Case 4: Idle Hover detection (Check mouse near frustum handles)
    if (!isDrawing && !isErasing && !activeDrag) {
      checkFrustumHover(coords);
    }
  }

  function handleCanvasMouseUp() {
    if (isDrawing) {
      isDrawing = false;
      currentStroke = null;
      elBtnSpawnManual.disabled = strokes.length === 0;
    }
    if (activeDrag) {
      if (activeDrag.type === 'intersection') {
        elMergeToast.classList.remove('show');
        if (nearbyIntersectionCandidate) {
          const stroke = strokes.find(s => s.id === activeDrag.strokeId);
          if (stroke) {
            const f1 = stroke.frustums[activeDrag.pairIndex];
            const f2 = stroke.frustums[activeDrag.pairIndex + 1];
            const p1 = stroke.points[f1.anchorIndex];
            const p2 = stroke.points[f2.anchorIndex];
            
            // Snap angles to the merge target
            f1.angle = Math.atan2(nearbyIntersectionCandidate.y - p1.y, nearbyIntersectionCandidate.x - p1.x);
            f2.angle = Math.atan2(nearbyIntersectionCandidate.y - p2.y, nearbyIntersectionCandidate.x - p2.x);
            f1.isCustomAngle = true;
            f2.isCustomAngle = true;
            
            recomputeDefaultFrustumAngles(stroke);
            redraw();
            showToast("Merged view points!");
          }
        }
      }
      activeDrag = null;
      nearbyIntersectionCandidate = null;
      document.body.style.userSelect = '';
    }
    if (isErasing) {
      isErasing = false;
      // If we didn't actually delete anything, pop the saved state back off
      if (!hasErasedAnything && undoStack.length > 0) {
        undoStack.pop();
        updateHistoryButtons();
      }
    }
    updateStats();
  }

  // --- Touch Support Adapters ---
  function handleCanvasTouchStart(e) {
    if (e.touches.length === 1) {
      e.preventDefault();
      handleCanvasMouseDown(e);
    }
  }

  function handleCanvasTouchMove(e) {
    if (e.touches.length === 1) {
      e.preventDefault();
      handleCanvasMouseMove(e);
    }
  }

  function handleCanvasTouchEnd(e) {
    handleCanvasMouseUp();
  }

  // --- Keyboard Event Handler ---
  function handleKeyDown(e) {
    // Undo: Ctrl + Z
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undo();
    }
    // Redo: Ctrl + Y or Ctrl + Shift + Z
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
      e.preventDefault();
      redo();
    }
  }

  // --- Frustum Spawning Logic ---
  function spawnFrustumOnStroke(stroke, anchorIndex) {
    const point = stroke.points[anchorIndex];
    if (!point) return;

    // Get tangent direction at this index
    const angle = getTangentAngleAtIndex(stroke.points, anchorIndex);
    
    // Default facing angle: perpendicular to path (+90 deg)
    const defaultFacing = angle + Math.PI / 2;

    const newFrustum = {
      id: Math.random().toString(36).substr(2, 9),
      anchorIndex: anchorIndex,
      angle: defaultFacing,
      isCustomAngle: false,
      color: activeFrustumColor
    };

    stroke.frustums.push(newFrustum);
    
    // Recompute any auto-intersection facing directions
    recomputeDefaultFrustumAngles(stroke);
  }

  function spawnFrustumAtEnd() {
    if (strokes.length === 0) return;
    const lastStroke = strokes[strokes.length - 1];
    const lastIdx = lastStroke.points.length - 1;
    
    // Check if there is already a frustum anchored at the very end
    const alreadyExists = lastStroke.frustums.some(f => f.anchorIndex === lastIdx);
    if (alreadyExists) return;

    saveHistoryState();
    spawnFrustumOnStroke(lastStroke, lastIdx);
    updateStats();
    redraw();
  }

  // --- Geometry/Calculations for Frustum Rays & Alignment ---
  
  function getTangentAngleAtIndex(points, index) {
    if (points.length < 2) return 0;
    
    let pPrev, pNext;
    if (index === 0) {
      pPrev = points[0];
      pNext = points[1];
    } else if (index === points.length - 1) {
      pPrev = points[index - 1];
      pNext = points[index];
    } else {
      pPrev = points[index - 1];
      pNext = points[index + 1];
    }
    
    return Math.atan2(pNext.y - pPrev.y, pNext.x - pPrev.x);
  }

  // Recomputes the default (non-customized) angles of frustums
  function recomputeDefaultFrustumAngles(stroke) {
    const frustums = stroke.frustums;
    if (frustums.length === 0) return;

    for (let i = 0; i < frustums.length; i++) {
      const f = frustums[i];
      
      // If the user has manually rotated it, keep the angle
      if (f.isCustomAngle) continue;

      if (i < 2) {
        // First and second frustums defaults to perpendicular to the stroke tangent
        const tangent = getTangentAngleAtIndex(stroke.points, f.anchorIndex);
        f.angle = tangent + Math.PI / 2;
      } else {
        // Frustum m (m >= 3, index i >= 2)
        // Find intersection point of the rays of frustum m-2 and m-1
        const fPrev2 = frustums[i - 2];
        const fPrev1 = frustums[i - 1];
        
        const anchorPrev2 = stroke.points[fPrev2.anchorIndex];
        const anchorPrev1 = stroke.points[fPrev1.anchorIndex];
        const anchorSelf = stroke.points[f.anchorIndex];

        const intersect = getRayIntersection(
          anchorPrev2, fPrev2.angle,
          anchorPrev1, fPrev1.angle
        );

        if (intersect) {
          // Point at the intersection point!
          f.angle = Math.atan2(intersect.y - anchorSelf.y, intersect.x - anchorSelf.x);
        } else {
          // Parallel fallback
          const tangent = getTangentAngleAtIndex(stroke.points, f.anchorIndex);
          f.angle = tangent + Math.PI / 2;
        }
      }
    }
  }

  // Solves line intersection: P1 + t * u = P2 + s * v
  function getRayIntersection(p1, angle1, p2, angle2) {
    const ux = Math.cos(angle1);
    const uy = Math.sin(angle1);
    const vx = Math.cos(angle2);
    const vy = Math.sin(angle2);
    
    const det = ux * vy - uy * vx;
    if (Math.abs(det) < 1e-5) {
      return null; // parallel
    }
    
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    
    // Cramer's parameters
    const t = (dx * vy - dy * vx) / det;
    const s = (dx * ux - dy * uy) / det; // wait: let's verify this Cramer's formulation
    
    // Let's re-verify the equations:
    // t*ux - s*vx = dx
    // t*uy - s*vy = dy
    // Matrix: [ ux, -vx ] [ t ] = [ dx ]
    //         [ uy, -vy ] [ s ]   [ dy ]
    // Det: ux*(-vy) - (-vx)*uy = vx*uy - ux*vy.
    // Let's use standard cross-product solution:
    // t = (dx * (-vy) - dy * (-vx)) / det = (-dx * vy + dy * vx) / det.
    // Let's do it cleanly:
    // t = (dx * vy - dy * vx) / (ux * vy - uy * vx) -> wait, let's verify.
    // If we solve:
    // t * ux - s * vx = dx => s = (t * ux - dx) / vx
    // t * uy - (t * ux - dx) * vy / vx = dy
    // t * uy * vx - t * ux * vy + dx * vy = dy * vx
    // t * (uy * vx - ux * vy) = dy * vx - dx * vy
    // t = (dx * vy - dy * vx) / (ux * vy - uy * vx)
    // This matches: t = (dx * vy - dy * vx) / det where det = ux * vy - uy * vx. Correct!
    // Now solve for s:
    // s * vx = t * ux - dx => s = (t * ux - dx) / vx
    // Or symmetrically:
    // s = (dx * uy - dy * ux) / (ux * vy - uy * vx) -> let's check:
    // t * uy - s * vy = dy => s * vy = t * uy - dy
    // s = (t * uy - dy) / vy = (((dx * vy - dy * vx) * uy) / det - dy * vy) / (vy * det) =>
    // s = (dx * uy - dy * ux) / det.
    // Yes! Let's check s parameter:
    // P1 + t * u = P2 + s * v.
    // Let's verify:
    // p1.x + t * ux = p2.x + s * vx
    // p1.y + t * uy = p2.y + s * vy
    // If t > 0 and s > 0, the rays intersect in the positive direction of both cameras.
    const s_param = (dx * uy - dy * ux) / det;
    
    if (t > 0 && s_param > 0) {
      return {
        x: p1.x + t * ux,
        y: p1.y + t * uy
      };
    }
    
    return null;
  }

  function findNearbyIntersection(excludeStrokeId, excludePairIndex, coords) {
    const PROXIMITY_LIMIT = 25; // pixels
    
    for (let sIdx = 0; sIdx < strokes.length; sIdx++) {
      const stroke = strokes[sIdx];
      const frustums = stroke.frustums;
      if (frustums.length < 3) continue;
      
      for (let i = 2; i < frustums.length; i++) {
        // Exclude the currently dragged intersection
        if (stroke.id === excludeStrokeId && (i - 2) === excludePairIndex) {
          continue;
        }
        
        const fPrev2 = frustums[i - 2];
        const fPrev1 = frustums[i - 1];
        const pPrev2 = stroke.points[fPrev2.anchorIndex];
        const pPrev1 = stroke.points[fPrev1.anchorIndex];
        
        const intersect = getRayIntersection(pPrev2, fPrev2.angle, pPrev1, fPrev1.angle);
        if (intersect) {
          const dist = Math.hypot(coords.x - intersect.x, coords.y - intersect.y);
          if (dist <= PROXIMITY_LIMIT) {
            return {
              strokeId: stroke.id,
              pairIndex: i - 2,
              x: intersect.x,
              y: intersect.y
            };
          }
        }
      }
    }
    return null;
  }

  // --- Eraser Intersection Check ---
  function eraseStrokesAt(point) {
    let deletedAny = false;
    for (let i = strokes.length - 1; i >= 0; i--) {
      const stroke = strokes[i];
      let isHit = false;
      
      for (let j = 1; j < stroke.points.length; j++) {
        const d = distanceToSegment(point, stroke.points[j - 1], stroke.points[j]);
        if (d <= ERASER_RADIUS) {
          isHit = true;
          break;
        }
      }
      
      if (isHit) {
        strokes.splice(i, 1);
        deletedAny = true;
        hasErasedAnything = true;
      }
    }
    
    if (deletedAny) {
      elBtnSpawnManual.disabled = strokes.length === 0;
      updateStats();
      redraw();
    }
  }

  function distanceToSegment(p, p1, p2) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const l2 = dx * dx + dy * dy;
    
    if (l2 === 0) return Math.hypot(p.x - p1.x, p.y - p1.y);
    
    let t = ((p.x - p1.x) * dx + (p.y - p1.y) * dy) / l2;
    t = Math.max(0, Math.min(1, t));
    
    const projX = p1.x + t * dx;
    const projY = p1.y + t * dy;
    
    return Math.hypot(p.x - projX, p.y - projY);
  }

  // --- Hover Interaction for Frustum Rotation handles ---
  function checkFrustumHover(mouseCoords) {
    return; // Disabled frustum features for now
    let bestHover = null;
    let bestIntersectionHover = null;
    
    // First, check if hovering over any projection ray intersections (only when visible)
    if (showFrustumLines) {
      const hoverPaddingIntersection = 10; // click radius in pixels
      
      for (let sIdx = 0; sIdx < strokes.length; sIdx++) {
        const stroke = strokes[sIdx];
        const frustums = stroke.frustums;
        if (frustums.length < 3) continue; // Need at least 3 frustums to have an intersection
        
        for (let i = 2; i < frustums.length; i++) {
          const fPrev2 = frustums[i - 2];
          const fPrev1 = frustums[i - 1];
          const pPrev2 = stroke.points[fPrev2.anchorIndex];
          const pPrev1 = stroke.points[fPrev1.anchorIndex];
          
          const intersect = getRayIntersection(pPrev2, fPrev2.angle, pPrev1, fPrev1.angle);
          if (intersect) {
            const dist = Math.hypot(mouseCoords.x - intersect.x, mouseCoords.y - intersect.y);
            if (dist < hoverPaddingIntersection) {
              bestIntersectionHover = {
                strokeId: stroke.id,
                pairIndex: i - 2,
                x: intersect.x,
                y: intersect.y
              };
              break;
            }
          }
        }
        if (bestIntersectionHover) break;
      }
    }

    if (bestIntersectionHover) {
      hoveredIntersection = bestIntersectionHover;
      hoveredFrustum = null;
      elDrawingCanvas.style.cursor = 'move';
      redraw();
      return;
    }

    const wasHoveredIntersection = hoveredIntersection;
    hoveredIntersection = null;

    const hoverPaddingApex = 25; // radius to hover near apex triangle
    const hoverPaddingHandle = 12; // radius to hover near outer handle dot
    const HANDLE_ARC_RADIUS = 36; // L (28) + 8px
    
    for (let sIdx = 0; sIdx < strokes.length; sIdx++) {
      const stroke = strokes[sIdx];
      for (let fIdx = 0; fIdx < stroke.frustums.length; fIdx++) {
        const frustum = stroke.frustums[fIdx];
        const anchor = stroke.points[frustum.anchorIndex];
        
        // Handle position
        const hX = anchor.x + HANDLE_ARC_RADIUS * Math.cos(frustum.angle);
        const hY = anchor.y + HANDLE_ARC_RADIUS * Math.sin(frustum.angle);
        
        const distHandle = Math.hypot(mouseCoords.x - hX, mouseCoords.y - hY);
        const distApex = Math.hypot(mouseCoords.x - anchor.x, mouseCoords.y - anchor.y);
        
        if (distHandle < hoverPaddingHandle) {
          bestHover = { strokeId: stroke.id, frustumIndex: fIdx, type: 'handle' };
          break;
        } else if (distApex < hoverPaddingApex) {
          bestHover = { strokeId: stroke.id, frustumIndex: fIdx, type: 'body' };
          // do not break immediately in case a handle is overlapping
        }
      }
      if (bestHover && bestHover.type === 'handle') break;
    }
    
    const wasHovered = hoveredFrustum;
    hoveredFrustum = bestHover;
    
    if (hoveredFrustum) {
      elDrawingCanvas.style.cursor = 'grab';
    } else {
      setTool(currentTool); // resets default crosshair or cell
    }
    
    if (JSON.stringify(wasHovered) !== JSON.stringify(hoveredFrustum) || wasHoveredIntersection !== null) {
      redraw();
    }
  }

  // --- History Stack Management ---
  function saveHistoryState() {
    // Keep stack size capped at 50
    if (undoStack.length >= 50) {
      undoStack.shift();
    }
    
    // Deep copy current strokes
    const stateStr = JSON.stringify(strokes);
    undoStack.push(stateStr);
    
    // Clear redo stack on new action
    redoStack = [];
    updateHistoryButtons();
  }

  function undo() {
    if (undoStack.length === 0) return;
    
    // Save current to redo
    redoStack.push(JSON.stringify(strokes));
    
    // Load from undo
    const stateStr = undoStack.pop();
    strokes = JSON.parse(stateStr);
    
    elBtnSpawnManual.disabled = strokes.length === 0;
    updateStats();
    updateHistoryButtons();
    redraw();
  }

  function redo() {
    if (redoStack.length === 0) return;
    
    // Save current to undo
    undoStack.push(JSON.stringify(strokes));
    
    // Load from redo
    const stateStr = redoStack.pop();
    strokes = JSON.parse(stateStr);
    
    elBtnSpawnManual.disabled = strokes.length === 0;
    updateStats();
    updateHistoryButtons();
    redraw();
  }

  function clearCanvas() {
    if (strokes.length === 0) return;
    saveHistoryState();
    strokes = [];
    elBtnSpawnManual.disabled = true;
    updateStats();
    redraw();
  }

  function deleteImage() {
    saveHistoryState();
    backgroundImage = null;
    strokes = [];
    undoStack = [];
    redoStack = [];
    
    // Reset file inputs
    elImageUploadInput.value = '';
    elImageUploadPromptInput.value = '';
    
    // UI layout transition back to empty state
    elUploadPrompt.style.display = 'flex';
    elCanvasContainer.style.display = 'none';
    
    // Disable actions
    elBtnClear.disabled = true;
    elBtnDeleteImage.disabled = true;
    elBtnCopy.disabled = true;
    elBtnDownload.disabled = true;
    elBtnUndo.disabled = true;
    elBtnRedo.disabled = true;
    elBtnSpawnManual.disabled = true;
    
    updateStats();
    redraw();
  }

  function updateHistoryButtons() {
    elBtnUndo.disabled = undoStack.length === 0;
    elBtnRedo.disabled = redoStack.length === 0;
  }

  function updateStats() {
    elStatPaths.textContent = strokes.length;
    let frustumCount = 0;
    strokes.forEach(s => frustumCount += s.frustums.length);
    elStatFrustums.textContent = frustumCount;
  }

  // --- Rendering Functions ---

  function redraw() {
    // Clear canvas
    ctx.clearRect(0, 0, elDrawingCanvas.width, elDrawingCanvas.height);
    
    if (!backgroundImage) return;
    
    // 1. Draw Background Image
    ctx.drawImage(backgroundImage, 0, 0);

    // 2. Draw Strokes and Arrowheads
    strokes.forEach(drawStrokePath);

    // 3. Draw Projection Lines / Intersections (if toggled) (Disabled)
    // if (showFrustumLines) {
    //   strokes.forEach(drawProjectionRays);
    // }

    // 4. Draw Camera Frustums & Rotation Handles (Disabled)
    // strokes.forEach(drawStrokeFrustums);
  }

  function drawStrokePath(stroke) {
    if (stroke.points.length < 2) return;

    ctx.save();
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
    for (let i = 1; i < stroke.points.length; i++) {
      ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
    }
    ctx.stroke();
    ctx.restore();

    // Draw feather-like arrow barbs along the stroke
    drawFeatherBarbs(stroke);
  }

  function drawFeatherBarbs(stroke) {
    const points = stroke.points;
    if (points.length < 2) return;

    const spacing = 45; // pixel gap between barbs
    const barbLength = stroke.arrowheadSize || arrowheadSize;
    const barbAngle = 0.52; // ~30 degrees relative to backward path vector

    // Accumulate points at exact intervals along segments
    let cumulativeDist = 0;
    let targetDist = spacing;
    
    for (let i = 1; i < points.length; i++) {
      const p1 = points[i - 1];
      const p2 = points[i];
      const segLength = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      
      while (targetDist <= cumulativeDist + segLength) {
        const ratio = (targetDist - cumulativeDist) / segLength;
        const x = p1.x + ratio * (p2.x - p1.x);
        const y = p1.y + ratio * (p2.y - p1.y);
        
        // Direction vector of the segment
        const dx = (p2.x - p1.x) / segLength;
        const dy = (p2.y - p1.y) / segLength;
        
        // Draw the barbs at (x, y) pointing backwards
        drawSingleBarbPair(x, y, dx, dy, barbLength, barbAngle, stroke.color, stroke.width * 0.75);
        
        targetDist += spacing;
      }
      cumulativeDist += segLength;
    }
  }

  function drawSingleBarbPair(x, y, dx, dy, len, angle, color, thickness) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.lineCap = 'round';

    // Backward unit vector
    const bx = -dx;
    const by = -dy;

    // Rotate backward vector left
    const lx = bx * Math.cos(angle) - by * Math.sin(angle);
    const ly = bx * Math.sin(angle) + by * Math.cos(angle);

    // Rotate backward vector right
    const rx = bx * Math.cos(-angle) - by * Math.sin(-angle);
    const ry = bx * Math.sin(-angle) + by * Math.cos(-angle);

    // Left barb line
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + lx * len, y + ly * len);
    ctx.stroke();

    // Right barb line
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + rx * len, y + ry * len);
    ctx.stroke();

    ctx.restore();
  }

  function drawProjectionRays(stroke) {
    const frustums = stroke.frustums;
    if (frustums.length < 2) return;

    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);

    // Draw rays and intersection points
    for (let i = 0; i < frustums.length; i++) {
      const f = frustums[i];
      
      if (i >= 2) {
        const fPrev2 = frustums[i - 2];
        const fPrev1 = frustums[i - 1];
        
        const pPrev2 = stroke.points[fPrev2.anchorIndex];
        const pPrev1 = stroke.points[fPrev1.anchorIndex];
        
        const intersect = getRayIntersection(
          pPrev2, fPrev2.angle,
          pPrev1, fPrev1.angle
        );

        if (intersect) {
          // Draw rays connecting previous frustums to the intersection point
          ctx.strokeStyle = 'rgba(0, 210, 255, 0.4)';
          ctx.beginPath();
          ctx.moveTo(pPrev2.x, pPrev2.y);
          ctx.lineTo(intersect.x, intersect.y);
          ctx.moveTo(pPrev1.x, pPrev1.y);
          ctx.lineTo(intersect.x, intersect.y);
          ctx.stroke();
          
          // Draw connecting ray from self to target to show alignment
          const pSelf = stroke.points[f.anchorIndex];
          ctx.strokeStyle = 'rgba(0, 210, 255, 0.2)';
          ctx.beginPath();
          ctx.moveTo(pSelf.x, pSelf.y);
          ctx.lineTo(intersect.x, intersect.y);
          ctx.stroke();

          // Check if this intersection point is hovered or being dragged
          const isHovered = hoveredIntersection && 
                            hoveredIntersection.strokeId === stroke.id && 
                            hoveredIntersection.pairIndex === i - 2;
          const isDragging = activeDrag && 
                             activeDrag.type === 'intersection' && 
                             activeDrag.strokeId === stroke.id && 
                             activeDrag.pairIndex === i - 2;
          const isHighlight = isHovered || isDragging;

          // Draw the intersection target node
          ctx.save();
          ctx.setLineDash([]); // solid circle
          
          if (isHighlight) {
            // Draw outer glow ring
            ctx.strokeStyle = 'rgba(0, 210, 255, 0.5)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.arc(intersect.x, intersect.y, 11, 0, 2 * Math.PI);
            ctx.stroke();
            
            // Draw inner node
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#00d2ff';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(intersect.x, intersect.y, 6.5, 0, 2 * Math.PI);
            ctx.fill();
            ctx.stroke();
          } else {
            // Check if another intersection point is currently being dragged
            const showProximity = activeDrag && 
                                  activeDrag.type === 'intersection' && 
                                  !(activeDrag.strokeId === stroke.id && activeDrag.pairIndex === i - 2);
            
            if (showProximity) {
              const isCandidate = nearbyIntersectionCandidate && 
                                  nearbyIntersectionCandidate.strokeId === stroke.id && 
                                  nearbyIntersectionCandidate.pairIndex === i - 2;
                                  
              // Draw proximity radius in green dotted circle
              ctx.save();
              ctx.strokeStyle = isCandidate ? '#10b981' : 'rgba(16, 185, 129, 0.4)';
              ctx.lineWidth = isCandidate ? 2.0 : 1.5;
              ctx.setLineDash([3, 3]);
              ctx.beginPath();
              ctx.arc(intersect.x, intersect.y, 25, 0, 2 * Math.PI);
              ctx.stroke();
              ctx.restore();
              
              if (isCandidate) {
                // Glow the node itself in green
                ctx.fillStyle = '#10b981';
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 2.0;
                ctx.beginPath();
                ctx.arc(intersect.x, intersect.y, 6.0, 0, 2 * Math.PI);
                ctx.fill();
                ctx.stroke();
                ctx.restore();
                ctx.restore(); // restore the initial save
                return; // skip default drawing
              }
            }

            ctx.fillStyle = '#00d2ff';
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(intersect.x, intersect.y, 4.5, 0, 2 * Math.PI);
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }
    
    ctx.restore();
  }

  function drawStrokeFrustums(stroke) {
    const frustums = stroke.frustums;
    
    frustums.forEach((frustum, fIdx) => {
      const anchor = stroke.points[frustum.anchorIndex];
      if (!anchor) return;
      
      const angle = frustum.angle;
      const color = frustum.color || activeFrustumColor;
      
      // Check if this frustum is currently hovered/active
      const isHovered = hoveredFrustum && hoveredFrustum.strokeId === stroke.id && hoveredFrustum.frustumIndex === fIdx;
      const isDragging = activeDrag && activeDrag.strokeId === stroke.id && activeDrag.frustumIndex === fIdx;
      const showUI = isHovered || isDragging;

      // Draw Frustum Shape
      drawSingleFrustum(anchor, angle, color, showUI);
    });
  }

  function drawSingleFrustum(anchor, angle, color, showUI) {
    const L = 26; // length of camera frustum frustum
    const alpha = 0.44; // half-angle of cone (~25 deg)
    const handleRadius = 36; // L (26) + 10px

    ctx.save();
    
    // Left & Right boundary points
    const lx = anchor.x + L * Math.cos(angle - alpha);
    const ly = anchor.y + L * Math.sin(angle - alpha);
    const rx = anchor.x + L * Math.cos(angle + alpha);
    const ry = anchor.y + L * Math.sin(angle + alpha);

    // 1. Draw solid shaded triangle field of view
    ctx.fillStyle = showUI ? 'rgba(0, 210, 255, 0.22)' : 'rgba(0, 210, 255, 0.12)';
    ctx.strokeStyle = color;
    ctx.lineWidth = showUI ? 2 : 1.5;
    ctx.lineJoin = 'round';
    
    ctx.beginPath();
    ctx.moveTo(anchor.x, anchor.y);
    ctx.lineTo(lx, ly);
    ctx.lineTo(rx, ry);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 2. Draw Apex Point (Camera focal point dot)
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(anchor.x, anchor.y, 4, 0, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 3. Draw Rotational Handle Overlay UI
    if (showUI) {
      // Rotation Arc Guider
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(anchor.x, anchor.y, handleRadius, angle - 1.1, angle + 1.1);
      ctx.stroke();

      // Dashed alignment ray down center
      ctx.beginPath();
      ctx.moveTo(anchor.x, anchor.y);
      ctx.lineTo(anchor.x + handleRadius * Math.cos(angle), anchor.y + handleRadius * Math.sin(angle));
      ctx.stroke();

      // Outer adjustment Handle Circle
      const hx = anchor.x + handleRadius * Math.cos(angle);
      const hy = anchor.y + handleRadius * Math.sin(angle);
      
      ctx.save();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(hx, hy, 5.5, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  // --- Copy / Download Exporters ---

  function getCleanRenderDataUrl() {
    // Save current hover and ray states temporarily
    const prevHover = hoveredFrustum;
    const prevShowFrustumLines = showFrustumLines;
    
    hoveredFrustum = null;
    showFrustumLines = false; // Hide frustum rays in copy/download exports
    
    redraw();
    const dataUrl = elDrawingCanvas.toDataURL('image/png');
    
    // Restore states & redraw
    hoveredFrustum = prevHover;
    showFrustumLines = prevShowFrustumLines;
    redraw();
    
    return dataUrl;
  }

  function downloadCanvasImage() {
    if (!backgroundImage) return;
    const url = getCleanRenderDataUrl();
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `omni-draw-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  async function copyToClipboard() {
    if (!backgroundImage) return;
    
    // Draw clean state to offscreen or clear handles
    const url = getCleanRenderDataUrl();
    
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      await navigator.clipboard.write([
        new ClipboardItem({
          [blob.type]: blob
        })
      ]);
      
      showToast('Overlay Image copied to clipboard!');
    } catch (err) {
      console.error('Failed to copy image: ', err);
      // Fallback
      showToast('Error: Unable to copy to clipboard.');
    }
  }

  function showToast(message) {
    const elToast = document.createElement('div');
    elToast.className = 'toast-notice';
    elToast.innerHTML = `
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
      <span>${message}</span>
    `;
    document.body.appendChild(elToast);
    
    setTimeout(() => {
      document.body.removeChild(elToast);
    }, 2500);
  }

  // --- Start the App ---
  init();
})();
