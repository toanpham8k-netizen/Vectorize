/**
 * Built-in Raster Sample Generator for Designers
 * Generates realistic anti-aliased PNG bitmaps (Logos, Badges, Line Art, Pixel Art)
 * so Designers can test single or batch Pixel -> Vector conversion with 1 click!
 */
(function (globalScope) {
  'use strict';

  function canvasToFile(canvas, filename, mimeType) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        const file = new File([blob], filename, { type: mimeType || 'image/png' });
        resolve(file);
      }, mimeType || 'image/png', 0.92);
    });
  }

  async function generateSampleFiles() {
    const samples = [];

    // Sample 1: Anti-Aliased Modern Geometric Brand Logo (Transparent PNG)
    {
      const c = document.createElement('canvas');
      c.width = 520;
      c.height = 520;
      const ctx = c.getContext('2d');

      // Outer rounded hexagon-like shield
      ctx.save();
      ctx.translate(260, 260);
      ctx.fillStyle = '#141B2D';
      ctx.beginPath();
      ctx.arc(0, 0, 210, 0, Math.PI * 2);
      ctx.fill();

      // Vibrant coral crescent
      ctx.fillStyle = '#FF5A5F';
      ctx.beginPath();
      ctx.arc(-18, -6, 150, Math.PI * 0.62, Math.PI * 1.48);
      ctx.quadraticCurveTo(-82, 4, -24, 134);
      ctx.closePath();
      ctx.fill();

      // Crisp geometric lightning / pen nib mark in golden yellow
      ctx.fillStyle = '#FFB400';
      ctx.beginPath();
      ctx.moveTo(28, -148);
      ctx.lineTo(132, -16);
      ctx.lineTo(46, -16);
      ctx.lineTo(84, 138);
      ctx.lineTo(-68, -4);
      ctx.lineTo(14, -4);
      ctx.closePath();
      ctx.fill();

      // Clean white accent circle eye
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(28, -58, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      samples.push(await canvasToFile(c, 'Logo-Thuong-Hieu-AA.png', 'image/png'));
    }

    // Sample 2: Cute Mascot Sticker Badge on Solid White JPG-style Background (tests Auto Remove BG + AA!)
    {
      const c = document.createElement('canvas');
      c.width = 540;
      c.height = 540;
      const ctx = c.getContext('2d');

      // White background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, 540, 540);

      // Teal circular badge
      ctx.fillStyle = '#00A896';
      ctx.beginPath();
      ctx.arc(270, 275, 205, 0, Math.PI * 2);
      ctx.fill();

      // Fox/Cat ears
      ctx.fillStyle = '#F77F00';
      ctx.beginPath();
      ctx.moveTo(135, 225);
      ctx.lineTo(155, 98);
      ctx.lineTo(245, 168);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(405, 225);
      ctx.lineTo(385, 98);
      ctx.lineTo(295, 168);
      ctx.closePath();
      ctx.fill();

      // Inner ear cream triangles
      ctx.fillStyle = '#FFF3D6';
      ctx.beginPath();
      ctx.moveTo(156, 205);
      ctx.lineTo(168, 128);
      ctx.lineTo(222, 172);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(384, 205);
      ctx.lineTo(372, 128);
      ctx.lineTo(318, 172);
      ctx.closePath();
      ctx.fill();

      // Head oval
      ctx.fillStyle = '#F77F00';
      ctx.beginPath();
      ctx.ellipse(270, 285, 148, 128, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cream cheeks / muzzle
      ctx.fillStyle = '#FFF3D6';
      ctx.beginPath();
      ctx.ellipse(270, 326, 98, 74, 0, 0, Math.PI * 2);
      ctx.fill();

      // Eyes
      ctx.fillStyle = '#1D2432';
      ctx.beginPath();
      ctx.arc(212, 268, 20, 0, Math.PI * 2);
      ctx.arc(328, 268, 20, 0, Math.PI * 2);
      ctx.fill();

      // Eye sparkles
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(206, 261, 7, 0, Math.PI * 2);
      ctx.arc(322, 261, 7, 0, Math.PI * 2);
      ctx.fill();

      // Nose triangle
      ctx.fillStyle = '#D62828';
      ctx.beginPath();
      ctx.moveTo(252, 304);
      ctx.lineTo(288, 304);
      ctx.lineTo(270, 326);
      ctx.closePath();
      ctx.fill();

      samples.push(await canvasToFile(c, 'Mascot-Fox-Badge.jpg', 'image/jpeg'));
    }

    // Sample 3: Monoline Emblem / Typography Crest (Tests B&W / Sharp Serifs + Curves)
    {
      const c = document.createElement('canvas');
      c.width = 520;
      c.height = 520;
      const ctx = c.getContext('2d');

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, 520, 520);

      ctx.strokeStyle = '#111622';
      ctx.fillStyle = '#111622';
      ctx.lineWidth = 22;
      ctx.lineJoin = 'miter';

      // Outer diamond frame
      ctx.save();
      ctx.translate(260, 260);
      ctx.rotate(Math.PI / 4);
      ctx.strokeRect(-142, -142, 284, 284);
      ctx.restore();

      // Inner circle ring
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.arc(260, 260, 108, 0, Math.PI * 2);
      ctx.stroke();

      // Four-pointed star in center
      ctx.beginPath();
      ctx.moveTo(260, 176);
      ctx.quadraticCurveTo(268, 252, 344, 260);
      ctx.quadraticCurveTo(268, 268, 260, 344);
      ctx.quadraticCurveTo(252, 268, 176, 260);
      ctx.quadraticCurveTo(252, 252, 260, 176);
      ctx.closePath();
      ctx.fill();

      samples.push(await canvasToFile(c, 'LineArt-Monogram-Crest.png', 'image/png'));
    }

    // Sample 4: Shaded Curved Retro Fender & Wheel with Mottled Interior Noise (Tests Node Simplification & Mottle Cleanup!)
    {
      const c = document.createElement('canvas');
      c.width = 600;
      c.height = 600;
      const ctx = c.getContext('2d');

      // Dark outer silhouette
      ctx.fillStyle = '#181B22';
      ctx.beginPath();
      ctx.moveTo(210, 90);
      ctx.bezierCurveTo(270, 75, 290, 145, 255, 185);
      ctx.bezierCurveTo(345, 235, 425, 365, 435, 465);
      ctx.bezierCurveTo(495, 462, 525, 505, 515, 548);
      ctx.lineTo(130, 548);
      ctx.bezierCurveTo(120, 390, 155, 250, 190, 185);
      ctx.bezierCurveTo(155, 145, 165, 100, 210, 90);
      ctx.closePath();
      ctx.fill();

      // Inner dark-brown body fill
      ctx.fillStyle = '#3D322C';
      ctx.beginPath();
      ctx.moveTo(212, 110);
      ctx.bezierCurveTo(255, 102, 268, 148, 238, 182);
      ctx.bezierCurveTo(322, 232, 398, 355, 412, 480);
      ctx.bezierCurveTo(472, 478, 496, 508, 490, 532);
      ctx.lineTo(154, 532);
      ctx.bezierCurveTo(148, 392, 176, 258, 206, 182);
      ctx.bezierCurveTo(178, 148, 184, 116, 212, 110);
      ctx.closePath();
      ctx.fill();

      // Simulate noisy mottled shading blotches inside the dark-brown body (the exact cause of spaghetti nodes!)
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#4A3D36';
      for (let i = 0; i < 75; i++) {
        const bx = 175 + ((i * 37) % 210);
        const by = 195 + ((i * 53) % 245);
        ctx.beginPath();
        ctx.ellipse(bx, by, 10 + (i % 8), 3 + (i % 4), (i * 0.7), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Concentric wheel arch & small center hub at bottom
      ctx.fillStyle = '#181B22';
      ctx.beginPath();
      ctx.arc(285, 515, 122, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#4B4E57';
      ctx.beginPath();
      ctx.arc(285, 515, 102, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#181B22';
      ctx.beginPath();
      ctx.arc(285, 505, 18, 0, Math.PI * 2);
      ctx.fill();

      samples.push(await canvasToFile(c, 'Minh-Hoa-Cong-Nhieu-Bong.png', 'image/png'));
    }

    // Sample 5: Light Cream/White Sneaker on Light Studio Backdrop (Torture Test for White-on-White Background Removal!)
    {
      const c = document.createElement('canvas');
      c.width = 620;
      c.height = 460;
      const ctx = c.getContext('2d');

      // Soft light-grey studio sweep background (#F3F4F6 -> #ECEEF2)
      const bgGrad = ctx.createLinearGradient(0, 0, 0, 460);
      bgGrad.addColorStop(0, '#F5F6F8');
      bgGrad.addColorStop(1, '#EBECEF');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, 620, 460);

      // Off-white / cream sneaker body (#E4E3DF with subtle #C8C6C0 edge definition)
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(95, 315);
      ctx.bezierCurveTo(92, 265, 165, 245, 248, 215);
      ctx.bezierCurveTo(285, 198, 312, 152, 348, 154);
      ctx.bezierCurveTo(378, 156, 392, 195, 435, 192);
      ctx.bezierCurveTo(475, 188, 512, 162, 528, 195);
      ctx.bezierCurveTo(548, 242, 542, 308, 530, 336);
      ctx.lineTo(102, 342);
      ctx.closePath();
      ctx.fillStyle = '#E3E2DD';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#C2C0BA';
      ctx.stroke();

      // White foam midsole
      ctx.beginPath();
      ctx.moveTo(86, 332);
      ctx.lineTo(540, 326);
      ctx.bezierCurveTo(548, 348, 538, 368, 515, 370);
      ctx.lineTo(104, 372);
      ctx.bezierCurveTo(84, 370, 80, 348, 86, 332);
      ctx.closePath();
      ctx.fillStyle = '#EAE9E5';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#B8B6B0';
      ctx.stroke();

      // Teal 'N' Brand Emblem on side
      ctx.fillStyle = '#2B5B6C';
      ctx.beginPath();
      ctx.moveTo(295, 295);
      ctx.lineTo(312, 222);
      ctx.lineTo(334, 222);
      ctx.lineTo(356, 274);
      ctx.lineTo(368, 222);
      ctx.lineTo(388, 222);
      ctx.lineTo(370, 295);
      ctx.lineTo(348, 295);
      ctx.lineTo(326, 244);
      ctx.lineTo(315, 295);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      samples.push(await canvasToFile(c, 'Giay-Trang-Nen-Studio.jpg', 'image/jpeg'));
    }

    return samples;
  }

  globalScope.SampleGenerator = {
    generateSampleFiles
  };
})(typeof self !== 'undefined' ? self : window);
