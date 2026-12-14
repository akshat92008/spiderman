// Pinned Dec 13 source upload. A staged model is not proof of a valid gameplay rig.
export type UploadRole='citizen'|'police'|'vehicle'|'suit'|'hero'|'villain';
export interface UploadedModel {id:string;role:UploadRole;path:string;format:'glb'|'fbx';bytes:number;status:'staged'|'offline-optimization';textures:string[]}
export const DEC13_MODELS:UploadedModel[]=[
  {
    "id": "reach-civilian",
    "role": "citizen",
    "path": "models/characters/charactersreachcivilliansfemale.glb",
    "format": "glb",
    "bytes": 4663292,
    "status": "staged",
    "textures": []
  },
  {
    "id": "dress-woman",
    "role": "citizen",
    "path": "models/characters/woman_dress_2.glb",
    "format": "glb",
    "bytes": 19188476,
    "status": "staged",
    "textures": []
  },
  {
    "id": "elegant-woman",
    "role": "citizen",
    "path": "models/characters/elegant-woman/source/avatar spatial 1.fbx",
    "format": "fbx",
    "bytes": 86930077,
    "status": "offline-optimization",
    "textures": []
  },
  {
    "id": "casual-man",
    "role": "citizen",
    "path": "models/characters/man/source/man.fbx",
    "format": "fbx",
    "bytes": 44809622,
    "status": "staged",
    "textures": [
      "Henley___Longsleeve_diffuse.jpeg",
      "Henley___Longsleeve_specular.jpeg",
      "Jeans_diffuse.jpeg",
      "Jeans_specular.jpeg",
      "Slip-ons_diffuse.jpeg",
      "Slip-ons_specular.jpeg",
      "Std_Cornea_L_diffuse.png",
      "Std_Cornea_R_diffuse.png",
      "Std_Eye_L_diffuse.png",
      "Std_Eye_Occlusion_L_diffuse.jpeg",
      "Std_Eye_Occlusion_L_opacity.jpeg",
      "Std_Eye_Occlusion_R_diffuse.jpeg",
      "Std_Eye_Occlusion_R_opacity.jpeg",
      "Std_Eye_R_diffuse.png",
      "Std_Eyelash_diffuse.jpeg",
      "Std_Eyelash_opacity.jpeg",
      "Std_Lower_Teeth_diffuse.png",
      "Std_Nails_diffuse.jpeg",
      "Std_Skin_Arm_diffuse.jpeg",
      "Std_Skin_Body_diffuse.jpeg",
      "Std_Skin_Head_diffuse.jpeg",
      "Std_Skin_Leg_diffuse.jpeg",
      "Std_Tearline_L_diffuse.jpeg",
      "Std_Tearline_R_diffuse.jpeg",
      "Std_Tearline_R_opacity.jpeg",
      "Std_Tongue_reflection.png",
      "Std_Upper_Teeth_diffuse.png"
    ]
  },
  {
    "id": "business-man",
    "role": "citizen",
    "path": "models/characters/indian-man-in-suit/source/Male Standing Pose.fbx",
    "format": "fbx",
    "bytes": 17938825,
    "status": "staged",
    "textures": [
      "ARARAT_Color_1K.jpeg",
      "ARARAT_Normal_1K.jpeg",
      "AvatarBodyMale_Color_1K.jpeg",
      "AvatarBodyMale_Normal1_1K.jpeg",
      "AvatarEyes_Color_512.jpeg",
      "AvatarEyes_Normal_512.jpeg",
      "AvatarHeadMale_Color_1K.jpeg",
      "AvatarHeadMale_Normal1_1K.jpeg",
      "AvatarLeftCornea_Color_512.jpeg",
      "AvatarRightCornea_Color_512.jpeg",
      "AvatarTeeth_Color_1K.jpeg",
      "AvatarTeeth_Normal1_1K.jpeg",
      "glasses_10_Color_256.png"
    ]
  },
  {
    "id": "talking-man",
    "role": "citizen",
    "path": "models/characters/talking-man/source/Talking.fbx",
    "format": "fbx",
    "bytes": 47930719,
    "status": "staged",
    "textures": [
      "Remy_Body_Diffuse.png",
      "Remy_Body_Normal.png",
      "Remy_Body_Opacity.png",
      "Remy_Body_Specular.png",
      "Remy_Bottom_Diffuse.png",
      "Remy_Bottom_Normal.png",
      "Remy_Bottom_Specular.png",
      "Remy_Hair_Diffuse.png",
      "Remy_Hair_Normal.png",
      "Remy_Hair_Opacity.png",
      "Remy_Hair_Specular.png",
      "Remy_Shoes_Diffuse.png",
      "Remy_Shoes_Normal.png",
      "Remy_Shoes_Specular.png",
      "Remy_Top_Diffuse.png",
      "Remy_Top_Normal.png",
      "Remy_Top_Specular.png"
    ]
  },
  {
    "id": "female-officer",
    "role": "police",
    "path": "models/characters/female-police-officer-fully-rigged-3d-character/source/p_Top_diffuse.fbx",
    "format": "fbx",
    "bytes": 13853197,
    "status": "staged",
    "textures": [
      "p_Body_diffuse.png",
      "p_Body_normal.png",
      "p_Body_specular.png",
      "p_Bottom_diffuse.png",
      "p_Bottom_normal.png",
      "p_Bottom_specular.png",
      "p_Eyewear_diffuse.png",
      "p_Eyewear_normal.png",
      "p_Eyewear_specular.png",
      "p_Hair_diffuse.png",
      "p_Hair_normal.png",
      "p_Hair_specular.png",
      "p_Shoes_diffuse.png",
      "p_Shoes_normal.png",
      "p_Shoes_specular.png",
      "p_Top_diffuse.png",
      "p_Top_normal.png",
      "p_Top_specular.png"
    ]
  },
  {
    "id": "patrol-officer",
    "role": "police",
    "path": "models/characters/low-poly-police-officer/source/Police officer 3d model made by meshy ai.fbx",
    "format": "fbx",
    "bytes": 4507531,
    "status": "staged",
    "textures": [
      "Image_0.jpeg"
    ]
  },
  {
    "id": "tactical-officer",
    "role": "police",
    "path": "models/characters/tactical_response_officer.glb",
    "format": "glb",
    "bytes": 10994264,
    "status": "staged",
    "textures": []
  },
  {
    "id": "police-cruiser",
    "role": "vehicle",
    "path": "models/vehicles/police_car.glb",
    "format": "glb",
    "bytes": 9502908,
    "status": "staged",
    "textures": []
  },
  {
    "id": "ambulance",
    "role": "vehicle",
    "path": "models/vehicles/shvan-92-ambulance/source/chvan_ambulance.fbx",
    "format": "fbx",
    "bytes": 6718755,
    "status": "staged",
    "textures": [
      "Carbadges_misc_U_dif.png",
      "Carbadges_misc_U_height.jpg",
      "Carpaint_Gen_tile20_Met.png",
      "Carpaint_Gen_tile20_Spec.png",
      "Generic_bodymat_dif.jpg",
      "Numberplates_Misk_U_Dif.png",
      "Numberplates_Misk_U_Height.png",
      "RB1c_Tire_1k_Dif.jpg",
      "RB1c_Tire_1k_Height.jpg",
      "RB1c_Tire_1k_Met.jpg",
      "RB1c_Tire_1k_Rough.jpg",
      "Shvan92_AMB_Dif.jpg",
      "UCB_BOTTOM_DIF.jpg",
      "UCB_BOTTOM_Height.jpg",
      "UCB_BOTTOM_met.jpg",
      "UCB_BOTTOM_rough.jpg",
      "UCB_Interiors_1_Dif.jpg",
      "UCB_Interiors_1_Height.jpg",
      "UCB_Interiors_1_Met.jpg",
      "UCB_Interiors_1_Rough.jpg",
      "UCB_Lights_and_Glass_Dif.jpg"
    ]
  },
  {
    "id": "iron-spider",
    "role": "suit",
    "path": "models/characters/iron_spider_-_avengers_infinity_war.glb",
    "format": "glb",
    "bytes": 11011968,
    "status": "staged",
    "textures": []
  },
  {
    "id": "iron-man",
    "role": "hero",
    "path": "models/characters/iron_man.glb",
    "format": "glb",
    "bytes": 18814820,
    "status": "staged",
    "textures": []
  },
  {
    "id": "iron-man-mark7",
    "role": "hero",
    "path": "models/characters/iron-man-mark-7/source/iron_man_mark_7.glb",
    "format": "glb",
    "bytes": 12043092,
    "status": "staged",
    "textures": []
  },
  {
    "id": "punisher",
    "role": "hero",
    "path": "models/characters/the_punisher_-_vengeful_vigilante.glb",
    "format": "glb",
    "bytes": 13867636,
    "status": "staged",
    "textures": []
  },
  {
    "id": "abomination",
    "role": "villain",
    "path": "models/characters/free_marvel_abomination_fully_rigged_textured.glb",
    "format": "glb",
    "bytes": 3633400,
    "status": "staged",
    "textures": []
  },
  {
    "id": "friendly-neighborhood",
    "role": "suit",
    "path": "models/characters/friendly-neighborhood-spider-man/source/Friendly Neighborhood Spider-Man.fbx",
    "format": "fbx",
    "bytes": 212174644,
    "status": "offline-optimization",
    "textures": []
  },
  {
    "id": "spider-man-official",
    "role": "suit",
    "path": "models/characters/spider-man/source/SpiderManOfficial.fbx",
    "format": "fbx",
    "bytes": 29398108,
    "status": "staged",
    "textures": [
      "1_-_Lentes_-_Difusse.jpg",
      "NewDiffuse.png",
      "spec2.png",
      "wrinkles.png"
    ]
  },
  {
    "id": "fortnite-iron-man",
    "role": "hero",
    "path": "models/characters/iron-man-fortnite-bp-skin-fortnite-x-marvel/source/untitled.fbx",
    "format": "fbx",
    "bytes": 27937046,
    "status": "staged",
    "textures": [
      "T_M_MED_HighTower_Tomato_Body_D.tga.png",
      "T_M_MED_HighTower_Tomato_Body_E.tga.png",
      "T_M_MED_HighTower_Tomato_Body_N.tga.png",
      "T_M_MED_HighTower_Tomato_Body_S.tga.png",
      "T_M_MED_HighTower_Tomato_FaceAcc_D.tga.png",
      "T_M_MED_HighTower_Tomato_FaceAcc_E.tga.png",
      "T_M_MED_HighTower_Tomato_FaceAcc_N.tga.png",
      "T_M_MED_HighTower_Tomato_FaceAcc_S.tga.png"
    ]
  }
];
DEC13_MODELS.push({id:'brand-new-day',role:'suit',path:'models/characters/spider-man_brand_new_day__spider-man.glb',format:'glb',bytes:55695132,status:'staged',textures:[]});
DEC13_MODELS.push({id:'iron-man-native',role:'hero',path:'models/characters/iron-man/source/iron man.fbx',format:'fbx',bytes:26820652,status:'staged',textures:[]});
// Converted GLB is produced from the pinned optimized source by the asset workflow.
DEC13_MODELS.push({id:'friendly-neighborhood-game',role:'suit',path:'arachnid-skyline/public/models/dec13/friendly-neighborhood-game/model.glb',format:'glb',bytes:0,status:'staged',textures:[]});
DEC13_MODELS.push(
 {id:'brand-new-day-mff',role:'suit',path:'models/characters/spider-man_brand_new_day_mff.glb',format:'glb',bytes:0,status:'staged',textures:[]},
 {id:'spider-man-mcu',role:'suit',path:'models/characters/spider_man_mcu.glb',format:'glb',bytes:0,status:'staged',textures:[]},
 {id:'magneto',role:'villain',path:'models/characters/magneto-marvel-rivals/source/Magneto_Animated_PBR.glb',format:'glb',bytes:0,status:'staged',textures:[]},
 {id:'darkseid',role:'villain',path:'models/characters/darkseidtexturedrigged.glb',format:'glb',bytes:0,status:'staged',textures:[]}
);
export const uploadUrl=(id:string)=>{const s=DEC13_MODELS.find(a=>a.id===id&&a.status==='staged');return s?'/models/dec13/'+(id==='brand-new-day'?'brand-new-day-game':s.id)+'/model.'+s.format:null;};
