# [HF Dataset] Ashen0li/tft-set17-unit-detector-yolo

- **URL**: https://huggingface.co/datasets/Ashen0li/tft-set17-unit-detector-yolo
- **다운로드 / 좋아요**: 334 / ♥ 0
- **최근 수정**: 2026-07-03
- **컬럼/피처**: text
- **샘플 행 수**: 18,014
- **포함 파일 (10486개)**: .gitattributes, README.md, UPLOAD.md, classes.txt, data.yaml, images/train/modelview_ref_tft17_aatrox_tft17_aatrox_yaw000.jpg, images/train/modelview_ref_tft17_aatrox_tft17_aatrox_yaw030.jpg, images/train/modelview_ref_tft17_aatrox_tft17_aatrox_yaw060.jpg, images/train/modelview_ref_tft17_aatrox_tft17_aatrox_yaw090.jpg, images/train/modelview_ref_tft17_aatrox_tft17_aatrox_yaw120.jpg, images/train/modelview_ref_tft17_aatrox_tft17_aatrox_yaw150.jpg, images/train/modelview_ref_tft17_aatrox_tft17_aatrox_yaw180.jpg, images/train/modelview_ref_tft17_aatrox_tft17_aatrox_yaw240.jpg, images/train/modelview_ref_tft17_aatrox_tft17_aatrox_yaw270.jpg, images/train/modelview_ref_tft17_aatrox_tft17_aatrox_yaw300.jpg, images/train/modelview_ref_tft17_aatrox_tft17_aatrox_yaw330.jpg, images/train/modelview_ref_tft17_akali_tft17_akali_yaw000.jpg, images/train/modelview_ref_tft17_akali_tft17_akali_yaw030.jpg, images/train/modelview_ref_tft17_akali_tft17_akali_yaw060.jpg, images/train/modelview_ref_tft17_akali_tft17_akali_yaw090.jpg

---


	
		
	
	
		TFT Set17 Unit Detector YOLO
	

YOLO-format unit detector dataset for TFT Set 17 experiments.
This package combines:

synthetic board screenshots made from arena textures and modelviewer unit renders
clean multi-angle modelviewer unit reference images

The dataset is intended for training a single-class unit object detector.

	
		
	
	
		Structure
	

images/train/*.jpg
images/val/*.jpg
labels/train/*.txt
labels/val/*.txt
data.yaml
classes.txt
manifest.json


	
		
	
	
		Counts… See the full description on the dataset page: https://huggingface.co/datasets/Ashen0li/tft-set17-unit-detector-yolo.